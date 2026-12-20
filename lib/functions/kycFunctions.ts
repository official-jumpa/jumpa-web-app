import { connectDB } from "@/lib/db";
import { createNotification } from "@/lib/functions/notificationFunctions";
import { recordUserActivity } from "@/lib/functions/userFunctions";
import {
  isValidNigerianPhone,
  normalizeNigerianPhone,
} from "@/lib/validations/bills.validation";
import {
  type IKYCSchema,
  type IKycDetails,
  type IKycPendingOutcome,
  type IKycSubmittedDetails,
  KYCSchema,
  type KycIdType,
  type KycStage,
  type KycStatus,
} from "@/models/KYCSchema";
import { User } from "@/models/User";
import {
  getEditablePersonalFields,
  getPersonalDetailValues,
  isKycRecordVerified,
  PERSONAL_DETAIL_FIELDS,
  type PersonalDetailValues,
} from "@/lib/kyc";
import { getCountryNameFromCode } from "@/lib/location";
import { checkReferralSoon } from "@/lib/referrals/progress";
import { formatOneLineError } from "@/lib/utils/api-best-practices";

// ── In-Memory KYC Cache Registry
declare global {
  var _kycRecordCache:
    | Map<string, { timestamp: number; data: IKYCSchema }>
    | undefined;
}

const kycRecordCache = (globalThis._kycRecordCache ??= new Map<
  string,
  { timestamp: number; data: IKYCSchema }
>());

export const KYC_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Invalidates cached KYC record for a specific user, or all users if no userId is provided.
 */
export function invalidateKycCache(userId?: string): void {
  if (userId) {
    kycRecordCache.delete(userId);
  } else {
    kycRecordCache.clear();
  }
}

/**
 * Retrieves the cached KYC record from memory cache.
 */
export function getCachedKycRecord(userId: string): IKYCSchema | null {
  const entry = kycRecordCache.get(userId);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > KYC_CACHE_TTL_MS) {
    kycRecordCache.delete(userId);
    return null;
  }
  return entry.data;
}

/**
 * Saves a KYC record to memory cache with a 5-minute TTL.
 */
export function setCachedKycRecord(
  userId: string,
  data: IKYCSchema,
): void {
  kycRecordCache.set(userId, { timestamp: Date.now(), data });
}

/**
 * Retrieves the user's KYC record by user ID.
 */
export async function getKycRecordByUserId(
  userId: string,
): Promise<IKYCSchema | null> {
  await connectDB();
  const record = await KYCSchema.findOne({ userId }).lean<IKYCSchema>();
  return record ?? null;
}

/**
 * Retrieves the user's KYC record, or initializes a new one if none exists.
 */
export async function getOrCreateKycRecord(
  userId: string,
): Promise<IKYCSchema> {
  await connectDB();

  // Atomic upsert: prevents race condition
  const record = await KYCSchema.findOneAndUpdate(
    { userId },
    {
      $setOnInsert: {
        userId,
        isCompleted: false,
        status: "not_started",
        stage: "intro",
        currentStep: 1,
        stepsCompleted: {
          personalDetails: false,
          document: false,
          selfie: false,
          verification: false,
        },
        provider: "toden",
      },
    },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
  );

  if (
    !record.isCompleted &&
    record.status !== "approved" &&
    record.status !== "verified" &&
    record.status !== "pending"
  ) {
    // If the record was rejected or is older than 24h, auto-evict stale media IDs
    const isExpired =
      record.updatedAt &&
      Date.now() - new Date(record.updatedAt).getTime() > 24 * 60 * 60 * 1000;
    const isFailed = record.status === "failed" || record.status === "rejected";

    if (
      (isExpired || isFailed) &&
      (record.docMediaId ||
        record.docBackMediaId ||
        record.selfieMediaId ||
        record.docPhotoUrl ||
        record.docBackPhotoUrl)
    ) {
      console.log(
        `[KYC] Auto-clearing ${isExpired ? "expired (>24h)" : "failed"} media IDs for user: ${userId}`,
      );
      record.docMediaId = undefined as any;
      record.docBackMediaId = undefined as any;
      record.selfieMediaId = undefined as any;
      record.docPhotoUrl = undefined as any;
      record.docBackPhotoUrl = undefined as any;
      record.selfiePhotoUrl = undefined as any;
      record.stepsCompleted = {
        personalDetails: Boolean(record.stepsCompleted?.personalDetails),
        document: false,
        selfie: false,
        verification: false,
      };
      await record.save();
    }
  }

  return record.toObject();
}

/**
 * Updates the user's current KYC flow stage and step number.
 */
export async function updateKycStage(
  userId: string,
  stage: KycStage,
  currentStep?: number,
): Promise<IKYCSchema | null> {
  await connectDB();

  const update: Record<string, unknown> = { stage };
  if (currentStep !== undefined) {
    update.currentStep = currentStep;
  }
  if (stage !== "intro" && stage !== "completed" && stage !== "failed") {
    update.status = "in_progress";
  }

  const updated = await KYCSchema.findOneAndUpdate(
    { userId },
    { $set: update },
    { returnDocument: "after", upsert: true, runValidators: true },
  ).lean<IKYCSchema>();

  return updated ?? null;
}

/**
 * Saves Step 1 user-submitted personal details (name, DOB, residential address) to KYCSchema.
 */
export async function saveKycSubmittedDetails(
  userId: string,
  details: IKycSubmittedDetails,
): Promise<IKYCSchema | null> {
  await connectDB();

  const updated = await KYCSchema.findOneAndUpdate(
    { userId },
    {
      $set: {
        status: "in_progress",
        stage: "tasks",
        submittedDetails: {
          firstName: details.firstName?.trim() || null,
          lastName: details.lastName?.trim() || null,
          dateOfBirth: details.dateOfBirth?.trim() || null,
          address: {
            street: details.address?.street?.trim() || null,
            city: details.address?.city?.trim() || null,
            state: details.address?.state?.trim() || null,
            postalCode: details.address?.postalCode?.trim() || null,
          },
        },
        "stepsCompleted.personalDetails": true,
        rejectionReason: null,
      },
    },
    { returnDocument: "after", upsert: true, runValidators: true },
  ).lean<IKYCSchema>();

  invalidateKycCache(userId);
  return updated ?? null;
}

/**
 * Fill-once backfill for a verified user. Writes only the personal details that
 * are still empty, never touches `status`, `stage` or `isCompleted`, and leaves
 * provider biodata (`details`) alone. The update filter re-checks that every
 * target field is still empty, so two racing requests cannot overwrite each
 * other. Returns null when nothing is editable or a field was filled meanwhile.
 */
export async function saveMissingPersonalDetails(
  userId: string,
  incoming: PersonalDetailValues,
): Promise<IKYCSchema | null> {
  await connectDB();

  const current = await KYCSchema.findOne({ userId }).lean<IKYCSchema>();
  if (!current) return null;

  const editable = getEditablePersonalFields(current);
  if (editable.length === 0) return null;

  const set: Record<string, string | boolean> = {};
  const stillEmpty: Record<string, unknown>[] = [];
  const merged = getPersonalDetailValues(current);

  for (const field of editable) {
    const value = incoming[field]?.trim();
    if (!value) return null;
    const path =
      field === "street" ||
      field === "city" ||
      field === "state" ||
      field === "postalCode"
        ? `submittedDetails.address.${field}`
        : `submittedDetails.${field}`;
    set[path] = value;
    stillEmpty.push({ [path]: { $in: [null, ""] } });
    merged[field] = value;
  }

  if (PERSONAL_DETAIL_FIELDS.every((field) => merged[field])) {
    set["stepsCompleted.personalDetails"] = true;
  }

  const updated = await KYCSchema.findOneAndUpdate(
    { userId, status: { $ne: "pending" }, $and: stillEmpty },
    { $set: set },
    { returnDocument: "after" },
  ).lean<IKYCSchema>();

  invalidateKycCache(userId);
  return updated ?? null;
}

/**
 * Saves uploaded document or selfie media IDs / storage URLs into the user's KYC record.
 */
export async function saveKycMedia(
  userId: string,
  params: {
    type: "document" | "document_front" | "document_back" | "selfie";
    mediaId?: string | null;
    idType?: KycIdType | null;
    idNumber?: string | null;
    docPhotoUrl?: string | null;
    docBackPhotoUrl?: string | null;
    selfiePhotoUrl?: string | null;
  },
): Promise<IKYCSchema | null> {
  await connectDB();

  const update: Record<string, unknown> = {
    status: "in_progress",
    stage: params.type === "selfie" ? "selfie" : "document",
    verificationId: null,
    rejectionReason: null,
    resolveAt: null,
    pendingOutcome: null,
  };

  if (params.type === "document" || params.type === "document_front") {
    if (params.mediaId) update.docMediaId = params.mediaId;
    if (params.idType) update.idType = params.idType;
    if (params.idNumber) update.idNumber = params.idNumber;
    if (params.docPhotoUrl) update.docPhotoUrl = params.docPhotoUrl;
    // Passport only needs front; NIN & licence become complete once back is uploaded (or front+number if passport)
    if (params.idType === "passport") {
      update["stepsCompleted.document"] = true;
    }
  } else if (params.type === "document_back") {
    if (params.mediaId) update.docBackMediaId = params.mediaId;
    if (params.docBackPhotoUrl) update.docBackPhotoUrl = params.docBackPhotoUrl;
    if (params.idType) update.idType = params.idType;
    if (params.idNumber) update.idNumber = params.idNumber;
    update["stepsCompleted.document"] = true;
  } else if (params.type === "selfie") {
    if (params.mediaId) update.selfieMediaId = params.mediaId;
    update["stepsCompleted.selfie"] = true;
    if (params.selfiePhotoUrl) update.selfiePhotoUrl = params.selfiePhotoUrl;
  }

  const updated = await KYCSchema.findOneAndUpdate(
    { userId },
    { $set: update },
    { returnDocument: "after", upsert: true, runValidators: true },
  ).lean<IKYCSchema>();

  invalidateKycCache(userId);
  return updated ?? null;
}

/**
 * Resets an in-progress or unapproved KYC draft for a user.
 * Clears uploaded document media IDs, selfie media IDs, ID number, submitted details, and resets flow steps.
 * Does not reset approved or pending verifications.
 */
export async function resetKycDraft(userId: string): Promise<boolean> {
  await connectDB();

  const record = await KYCSchema.findOne({ userId });
  if (
    !record ||
    record.isCompleted ||
    record.status === "approved" ||
    record.status === "verified" ||
    record.status === "pending"
  ) {
    return false;
  }

  await KYCSchema.updateOne(
    { userId },
    {
      $unset: {
        docMediaId: "",
        docBackMediaId: "",
        selfieMediaId: "",
        docPhotoUrl: "",
        docBackPhotoUrl: "",
        selfiePhotoUrl: "",
        idNumber: "",
        idType: "",
        verificationId: "",
        submittedDetails: "",
      },
      $set: {
        status: "not_started",
        stage: "intro",
        currentStep: 1,
        stepsCompleted: {
          personalDetails: false,
          document: false,
          selfie: false,
          verification: false,
        },
        liveness: null,
        rejectionReason: null,
        pendingOutcome: null,
        resolveAt: null,
      },
    },
  );

  invalidateKycCache(userId);
  return true;
}

/**
 * Saves user's government ID number into their KYC record.
 */
export async function saveKycId(
  userId: string,
  params: {
    idType: KycIdType;
    idNumber: string;
  },
): Promise<IKYCSchema | null> {
  await connectDB();
  return await KYCSchema.findOneAndUpdate(
    { userId },
    {
      $set: {
        idType: params.idType,
        idNumber: params.idNumber.trim(),
        "stepsCompleted.document": true,
        status: "in_progress",
      },
    },
    { returnDocument: "after", upsert: true, runValidators: true },
  ).lean<IKYCSchema>();
}

/**
 * Finalizes KYC verification after provider API verification succeeds or fails.
 */
export async function completeKycVerification(
  userId: string,
  params: {
    verificationId?: string | null;
    status: KycStatus;
    isCompleted: boolean;
    stage?: KycStage;
    provider?: string;
    idNumber?: string | null;
    details?: IKycDetails | null;
    rawResponse?: Record<string, unknown> | null;
    rejectionReason?: string | null;
  },
): Promise<IKYCSchema | null> {
  await connectDB();

  const update: Record<string, unknown> = {
    status: params.status,
    isCompleted: params.isCompleted,
    stage: params.stage ?? (params.isCompleted ? "completed" : "failed"),
    "stepsCompleted.verification": params.isCompleted,
  };

  if (params.provider) update.provider = params.provider;
  if (params.idNumber) update.idNumber = params.idNumber;
  if (params.verificationId) update.verificationId = params.verificationId;
  if (params.details) update.details = params.details;
  if (params.rawResponse) update.rawResponse = params.rawResponse;
  if (params.rejectionReason) update.rejectionReason = params.rejectionReason;

  if (params.isCompleted) {
    update.completedAt = new Date();
    update.pendingOutcome = null;
    update.resolveAt = null;
  } else if (params.status === "failed" || params.status === "rejected") {
    // Verification failed or was rejected. Clear transient media IDs & liveness so subsequent attempts
    // require fresh uploads and a fresh liveness video rather than resubmitting broken/expired media.
    update.docMediaId = null;
    update.docBackMediaId = null;
    update.selfieMediaId = null;
    update["stepsCompleted.document"] = false;
    update["stepsCompleted.selfie"] = false;
    update.liveness = null;
    update.pendingOutcome = null;
    update.resolveAt = null;
  }

  const updated = await KYCSchema.findOneAndUpdate(
    { userId },
    { $set: update },
    { returnDocument: "after", runValidators: true },
  ).lean<IKYCSchema>();

  // Invalidate KYC cache so subsequent queries fetch fresh verified data
  invalidateKycCache(userId);

  // KYC is step 2 of a referral; this may complete it.
  if (params.isCompleted) checkReferralSoon(userId);

  return updated ?? null;
}

/**
 * Stages an async KYC submission in `pending` (e.g. when the provider returns 202 processing).
 */
export async function stageKycVerification(
  userId: string,
  params: {
    verificationId?: string | null;
    pendingOutcome?: IKycPendingOutcome | null;
    rawResponse?: Record<string, unknown> | null;
    now?: Date;
  },
): Promise<IKYCSchema | null> {
  await connectDB();

  const submittedAt = params.now ?? new Date();

  const update: Record<string, unknown> = {
    status: "pending",
    isCompleted: false,
    stage: "verifying",
    "stepsCompleted.verification": false,
    submittedAt,
    resolveAt: submittedAt,
    pendingOutcome: params.pendingOutcome ?? null,
    rejectionReason: null,
  };
  if (params.verificationId) update.verificationId = params.verificationId;
  if (params.rawResponse) update.rawResponse = params.rawResponse;

  const updated = await KYCSchema.findOneAndUpdate(
    { userId },
    { $set: update },
    { returnDocument: "after", runValidators: true },
  ).lean<IKYCSchema>();

  invalidateKycCache(userId);
  return updated ?? null;
}

/**
 * Checks if a pending KYC record has passed its cooldown (`resolveAt`).
 * If still in cooldown, returns the record unchanged.
 * Once `now >= resolveAt`, atomically promotes any staged `pendingOutcome` (or
 * polls Toden if none was staged) to `approved` or `failed`, syncs the user
 * profile, triggers referrals, and sends an in-app notification.
 */
export async function finalizePendingKyc(
  userId: string,
  options?: { now?: Date; onStillPending?: (reason: string) => void },
): Promise<IKYCSchema | null> {
  await connectDB();

  const now = options?.now ?? new Date();
  const record = await KYCSchema.findOne({ userId }).lean<IKYCSchema>();
  if (!record) return null;

  const isPending = record.status === "pending" || record.stage === "verifying";
  if (!isPending) return record;

  // Enforce cooldown window before any pending -> approved/failed transition
  if (record.resolveAt && now < new Date(record.resolveAt)) {
    options?.onStillPending?.("cooldown_not_elapsed");
    return record;
  }

  // Case 1: Provider verdict was already staged at submit time
  if (record.pendingOutcome) {
    const outcome = record.pendingOutcome;
    const ageCheck =
      outcome.status === "approved"
        ? checkMinimumKycAge(outcome.details?.dateOfBirth, now)
        : { underAge: false, age: null };

    if (outcome.status === "approved" && !ageCheck.underAge) {
      const claimed = await KYCSchema.findOneAndUpdate(
        { userId, status: "pending" },
        {
          $set: {
            status: "approved",
            isCompleted: true,
            stage: "completed",
            "stepsCompleted.verification": true,
            completedAt: now,
            ...(outcome.details ? { details: outcome.details } : {}),
            ...(outcome.rawResponse ? { rawResponse: outcome.rawResponse } : {}),
            pendingOutcome: null,
            resolveAt: null,
          },
        },
        { returnDocument: "after", runValidators: true },
      ).lean<IKYCSchema>();

      if (claimed) {
        invalidateKycCache(userId);
        if (outcome.details) {
          await syncKycToUserProfile(userId, outcome.details).catch((err) =>
            console.warn(
              `[KYC Finalize] Profile sync failed for ${userId}: ${formatOneLineError(err)}`,
            ),
          );
        }
        checkReferralSoon(userId);
        await createNotification({
          userId,
          tab: "activities",
          type: "KYC_APPROVED",
          title: "Identity verified",
          body: "Your identity verification is complete. Higher limits and Naira accounts are now unlocked.",
          link: "/kyc",
        }).catch(() => {});
        return claimed;
      }
      return await KYCSchema.findOne({ userId }).lean<IKYCSchema>();
    }

    const failureReason = ageCheck.underAge
      ? KYC_UNDERAGE_REJECTION_REASON
      : outcome.rejectionReason ||
        "Identity verification could not be completed. Please try again.";

    // Staged failure (or underage rejection)
    const claimed = await KYCSchema.findOneAndUpdate(
      { userId, status: "pending" },
      {
        $set: {
          status: "failed",
          isCompleted: false,
          stage: "failed",
          "stepsCompleted.verification": false,
          "stepsCompleted.document": false,
          "stepsCompleted.selfie": false,
          docMediaId: null,
          docBackMediaId: null,
          selfieMediaId: null,
          liveness: null,
          rejectionReason: failureReason,
          ...(outcome.rawResponse ? { rawResponse: outcome.rawResponse } : {}),
          pendingOutcome: null,
          resolveAt: null,
        },
      },
      { returnDocument: "after", runValidators: true },
    ).lean<IKYCSchema>();

    if (claimed) {
      invalidateKycCache(userId);
      await createNotification({
        userId,
        tab: "activities",
        type: "KYC_FAILED",
        title: "Verification unsuccessful",
        body: failureReason,
        link: "/kyc",
      }).catch(() => {});
      return claimed;
    }
    return await KYCSchema.findOne({ userId }).lean<IKYCSchema>();
  }

  // Case 2: No staged outcome (provider returned 202 processing initially) — poll Toden now
  if (!record.verificationId) {
    options?.onStillPending?.("no_verification_id");
    return record;
  }
  try {
    const todenData = await checkTodenVerificationStatus(record.verificationId);
    if (!todenData) {
      options?.onStillPending?.("provider_poll_empty_or_error");
      return record;
    }

    const statusStr = String(todenData.status || "").toLowerCase();
    if (
      statusStr === "approved" ||
      statusStr === "verified" ||
      statusStr === "success" ||
      statusStr === "completed" ||
      statusStr === "passed" ||
      todenData.success === true
    ) {
      const verifiedDetails = parseTodenBiodata(todenData);
      const { underAge } = checkMinimumKycAge(verifiedDetails.dateOfBirth, now);
      if (underAge) {
        const updated = await completeKycVerification(userId, {
          verificationId: record.verificationId,
          status: "failed",
          isCompleted: false,
          stage: "failed",
          details: verifiedDetails,
          rejectionReason: KYC_UNDERAGE_REJECTION_REASON,
          rawResponse: todenData,
        });
        await createNotification({
          userId,
          tab: "activities",
          type: "KYC_FAILED",
          title: "Verification unsuccessful",
          body: KYC_UNDERAGE_REJECTION_REASON,
          link: "/kyc",
        }).catch(() => {});
        return updated;
      }

      const updated = await completeKycVerification(userId, {
        verificationId: record.verificationId,
        status: "approved",
        isCompleted: true,
        stage: "completed",
        details: verifiedDetails,
        rawResponse: todenData,
      });
      await syncKycToUserProfile(userId, verifiedDetails);
      await createNotification({
        userId,
        tab: "activities",
        type: "KYC_APPROVED",
        title: "Identity verified",
        body: "Your identity verification is complete. Higher limits and Naira accounts are now unlocked.",
        link: "/kyc",
      }).catch(() => {});
      return updated;
    }

    if (
      statusStr === "rejected" ||
      statusStr === "failed" ||
      statusStr === "declined" ||
      statusStr === "error" ||
      statusStr === "expired" ||
      statusStr === "cancelled" ||
      statusStr === "canceled"
    ) {
      const errorMsg = kycFailureMessage(todenData, record.idType);
      const updated = await completeKycVerification(userId, {
        verificationId: record.verificationId,
        status: "failed",
        isCompleted: false,
        stage: "failed",
        rejectionReason: errorMsg,
        rawResponse: todenData,
      });
      await createNotification({
        userId,
        tab: "activities",
        type: "KYC_FAILED",
        title: "Verification unsuccessful",
        body: errorMsg,
        link: "/kyc",
      }).catch(() => {});
      return updated;
    }

    options?.onStillPending?.(`provider_status:${statusStr || "unknown"}`);
  } catch (pollErr) {
    console.error(`[Toden] warning: ${formatOneLineError(pollErr)}`);
    options?.onStillPending?.(`poll_error:${formatOneLineError(pollErr)}`);
  }

  return record;
}

/**
 * Syncs verified KYC biodata (e.g. Full Name, Country) back to the primary User model.
 */
export async function syncKycToUserProfile(
  userId: string,
  details: IKycDetails,
): Promise<void> {
  await connectDB();

  const userUpdates: Record<string, unknown> = {};

  if (details.fullName) {
    userUpdates.name = details.fullName;
  } else if (details.firstName || details.lastName) {
    const parts = [details.firstName, details.middleName, details.lastName]
      .filter(Boolean)
      .join(" ");
    if (parts) userUpdates.name = parts;
  }

  const rawCountry = details.nationality || details.address?.country;
  if (rawCountry) {
    userUpdates.country = getCountryNameFromCode(rawCountry);
  }

  if (Object.keys(userUpdates).length > 0) {
    await User.findByIdAndUpdate(userId, { $set: userUpdates });
  }
}

/**
 * Checks whether a phone number is a valid Nigerian phone number.
 */
export function isNigerianPhoneNumber(input: string): boolean {
  if (!input) return false;
  const cleaned = input.trim().replace(/[^\d+]/g, "");

  if (cleaned.startsWith("+") && !cleaned.startsWith("+234")) {
    return false;
  }
  if (cleaned.startsWith("00")) {
    return false;
  }

  return isValidNigerianPhone(cleaned);
}

/**
 * Normalizes phone number to canonical E.164 (+234...) format.
 */
export function formatToCanonicalNigerianPhone(input: string): string {
  const normalized = normalizeNigerianPhone(input);
  return `+234${normalized.slice(1)}`;
}

/** Toden's v1 contact verifications; the legacy /api/kyc/contact/send ignores `maxSends`. */
function contactVerificationsUrl(): string {
  const base = process.env.TODEN_BASE_URL || process.env.MYAZA_TRUST_BASE_URL || "https://api.toden.co/api/kyc";
  return `${new URL(base).origin}/api/v1/contact/verifications`;
}

/** Customer copy for Toden's OTP error codes; the raw code is logged, never shown. */
const OTP_ERROR_MESSAGES: Record<string, string> = {
  send_rate_limited:
    "Too many codes requested. Enter the latest code you received, or try again in an hour.",
  send_failed: "We couldn't send the SMS. Please try again.",
  invalid_destination: "This number can't receive SMS. Please check it and try again.",
  challenge_expired: "This code has expired. Tap Resend Code for a new one.",
  too_many_attempts: "Too many wrong codes. Tap Resend Code for a new one.",
  challenge_not_found: "Verification session expired. Please request a new code.",
};

function otpErrorMessage(
  data: { error?: string; attemptsRemaining?: number } | null,
  status: number,
  fallback: string,
): string {
  const code = data?.error ?? "";
  if (code === "invalid_code") {
    return `Invalid code.${typeof data?.attemptsRemaining === "number" ? ` ${data.attemptsRemaining} attempt(s) remaining.` : ""}`;
  }
  if (OTP_ERROR_MESSAGES[code]) return OTP_ERROR_MESSAGES[code];
  if (status === 429) return "Phone verification is busy. Please try again in a few minutes.";
  return fallback;
}

/**
 * Sends a phone verification SMS OTP via Toden KYC REST API.
 */
export async function sendTodenPhoneOtp(params: {
  phone: string;
  userId?: string;
}): Promise<{
  success: boolean;
  challengeId: string;
  expiresAt?: string;
  deliveryChannel?: string;
  phone: string;
}> {
  const rawPhone = params.phone.trim();
  if (!isNigerianPhoneNumber(rawPhone)) {
    throw new Error(
      "Phone number verification is currently supported in Nigeria only (+234)",
    );
  }

  const canonicalPhone = formatToCanonicalNigerianPhone(rawPhone);

  await connectDB();
  const existingUser = await User.findOne({ phoneNumber: canonicalPhone });
  if (existingUser && (!params.userId || existingUser._id.toString() !== params.userId)) {
    throw new Error("This phone number is already in use");
  }

  const apiKey =
    process.env.TODEN_SECRET_KEY || process.env.TODEN_SANDBOX_KEY || process.env.MYAZA_TRUST_SECRET_KEY || process.env.MYAZA_TRUST_SANDBOX_KEY;
  const url = contactVerificationsUrl();

  if (!apiKey) {
    throw new Error(" API key is not configured");
  }

  console.log(`[Toden Phone OTP] Sending to ${canonicalPhone} via ${url}`);

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      channel: "phone",
      destination: canonicalPhone,
      country: "NG",
      codeLength: 6,
      via: "sms",
      // Toden's ceiling per number per hour (default 3); a slow SMS used to lock people out.
      maxSends: 5,
    }),
    signal: AbortSignal.timeout(20000),
  });

  const data = await res.json().catch(() => null);
  const verification = data?.contactVerification;

  if (!res.ok || !verification?.id) {
    console.error(
      `[toden_otp] send error: ${res.status} ${formatOneLineError(data?.error || data?.message || "no body")}`,
    );
    throw new Error(
      otpErrorMessage(data, res.status, "We couldn't send your code. Please try again later."),
    );
  }

  console.log(
    `[Toden Phone OTP] Dispatched challenge ${verification.id}, deliveryChannel: ${verification.deliveryChannel}`,
  );

  return {
    success: true,
    challengeId: verification.id,
    expiresAt: verification.expiresAt,
    deliveryChannel: verification.deliveryChannel,
    phone: canonicalPhone,
  };
}

/**
 * Checks a phone verification OTP code with Toden KYC API and updates the user record.
 */
export async function verifyTodenPhoneOtp(params: {
  phone: string;
  code: string;
  challengeId: string;
  userId: string;
}): Promise<{
  success: boolean;
  verified: boolean;
  phone: string;
  token?: string;
}> {
  const { phone, code, challengeId, userId } = params;

  if (!challengeId?.trim()) {
    throw new Error(
      "Missing verification challenge. Please request a new code.",
    );
  }
  if (!code?.trim()) {
    throw new Error("Please enter the verification code");
  }

  const canonicalPhone = formatToCanonicalNigerianPhone(phone);
  const apiKey =
    process.env.TODEN_SECRET_KEY || process.env.TODEN_SANDBOX_KEY || process.env.MYAZA_TRUST_SECRET_KEY || process.env.MYAZA_TRUST_SANDBOX_KEY;

  if (!apiKey) {
    throw new Error("API key is not configured");
  }

  console.log(`[Toden Phone OTP] Verifying code for challenge ${challengeId}`);

  const res = await fetch(
    `${contactVerificationsUrl()}/${encodeURIComponent(challengeId.trim())}/check`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ code: code.trim() }),
      signal: AbortSignal.timeout(20000),
    },
  );

  const data = await res.json().catch(() => null);
  const verification = data?.contactVerification;

  if (!res.ok || verification?.status !== "verified") {
    console.error(
      `[toden_otp] check error: ${res.status} ${formatOneLineError(data?.error || data?.message || verification?.status || "no body")}`,
    );
    throw new Error(otpErrorMessage(data, res.status, "Verification code failed"));
  }

  // The code proves the number it was sent to, not whichever number the browser submits.
  const digits = (value: string) => value.replace(/\D/g, "");
  if (digits(verification.destination ?? "") !== digits(canonicalPhone)) {
    console.error(`[toden_otp] check error: challenge ${challengeId} was sent to another number`);
    throw new Error("This code was sent to a different number. Please request a new code.");
  }

  await connectDB();

  // Pre-check for duplicate phone before attempting update to prevent Mongo E11000 crash
  const existingUser = await User.findOne({ phoneNumber: canonicalPhone });
  if (existingUser && existingUser._id.toString() !== userId) {
    throw new Error("This phone number is already in use");
  }

  // Update primary User record
  await User.findByIdAndUpdate(userId, {
    $set: {
      phoneNumber: canonicalPhone,
      phoneNumberVerified: true,
      phoneSkipped: false,
    },
  });

  // Log user activity
  await recordUserActivity({
    userId,
    action: "PHONE_NUMBER_VERIFIED",
    details: { phone: canonicalPhone, provider: "toden" },
  }).catch(() => {});

  // Send security alert notification
  await createNotification({
    userId,
    tab: "activities",
    type: "SECURITY_ALERT",
    title: "Phone Verified",
    body: `Your mobile number (${canonicalPhone}) has been verified successfully.`,
    metadata: { phone: canonicalPhone },
  }).catch(() => {});

  console.log(
    `[Toden Phone OTP] User ${userId} successfully verified phone ${canonicalPhone}`,
  );

  return {
    success: true,
    verified: true,
    phone: canonicalPhone,
  };
}

/**
 * Allows a user (especially international users outside Nigeria) to save their
 * phone number and skip SMS OTP verification, or skip the phone step for now.
 */
export async function skipPhoneVerification(params: {
  userId: string;
  phone?: string | null;
}): Promise<{
  success: boolean;
  skipped: boolean;
  phone: string | null;
}> {
  const { userId, phone } = params;
  await connectDB();

  const updateFields: Record<string, any> = {
    phoneSkipped: true,
  };

  const rawPhone = phone?.trim();
  if (rawPhone) {
    const cleaned = rawPhone.replace(/[^\d+]/g, "");
    if (cleaned.length >= 7) {
      const existingUser = await User.findOne({ phoneNumber: cleaned });
      if (existingUser && existingUser._id.toString() !== userId) {
        throw new Error("This phone number is already in use");
      }
      updateFields.phoneNumber = cleaned;
      updateFields.phoneNumberVerified = false;
    }
  }

  await User.findByIdAndUpdate(userId, {
    $set: updateFields,
  });

  await recordUserActivity({
    userId,
    action: "PHONE_NUMBER_SKIPPED",
    details: {
      phone: updateFields.phoneNumber ?? null,
      reason: "skipped_or_international",
    },
  }).catch(() => {});

  console.log(
    `[Phone Verification] User ${userId} skipped phone verification. Phone: ${updateFields.phoneNumber ?? "none"}`,
  );

  return {
    success: true,
    skipped: true,
    phone: updateFields.phoneNumber ?? null,
  };
}

export const ALLOWED_KYC_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "video/webm",
  "video/mp4",
  "application/pdf",
] as const;

export type AllowedKycMimeType = (typeof ALLOWED_KYC_MIME_TYPES)[number];

/**
 * Inspects binary magic bytes, declared MIME type, and filename extension
 * to determine the canonical MIME type supported by KYC providers.
 */
export function detectAndNormalizeKycMimeType(
  buffer: Buffer,
  declaredType?: string,
  fileName?: string,
): string {
  // 1. Magic byte inspection
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "image/png";
  }
  if (
    buffer.length >= 4 &&
    buffer.subarray(0, 4).toString("ascii") === "%PDF"
  ) {
    return "application/pdf";
  }

  // 2. Normalized declared type
  const norm = (declaredType || "").toLowerCase().trim();
  if (norm === "image/jpg" || norm === "image/jpeg" || norm === "image/pjpeg") {
    return "image/jpeg";
  }
  if (norm === "image/png") return "image/png";
  if (norm === "application/pdf") return "application/pdf";
  if (norm === "video/mp4") return "video/mp4";
  if (norm === "video/webm") return "video/webm";

  // 3. File extension fallback
  const ext = (fileName || "").split(".").pop()?.toLowerCase();
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "pdf") return "application/pdf";
  if (ext === "mp4") return "video/mp4";
  if (ext === "webm") return "video/webm";

  // Default fallback for camera/image captures
  return "image/jpeg";
}

/**
 * Resolves standard file extension for a given MIME type.
 */
export function getKycExtensionForMime(mime: string): string {
  switch (mime) {
    case "image/png":
      return "png";
    case "application/pdf":
      return "pdf";
    case "video/mp4":
      return "mp4";
    case "video/webm":
      return "webm";
    default:
      return "jpeg";
  }
}

/**
 * Checks whether a user has completed and approved identity verification (KYC).
 */
export async function isUserKycVerified(userId: string): Promise<boolean> {
  const record = await getKycRecordByUserId(userId);
  return isKycRecordVerified(record);
}

/**
 * Queries the latest verification result from Toden API for an ongoing verification.
 */
export async function checkTodenVerificationStatus(
  verificationId: string,
): Promise<any> {
  const apiKey =
    process.env.TODEN_SECRET_KEY || process.env.TODEN_SANDBOX_KEY || process.env.MYAZA_TRUST_SECRET_KEY || process.env.MYAZA_TRUST_SANDBOX_KEY;
  const baseUrl =
    process.env.TODEN_BASE_URL || process.env.MYAZA_TRUST_BASE_URL || "https://api.toden.co/api/kyc";

  if (!apiKey || !verificationId) return null;

  try {
    const res = await fetch(`${baseUrl}/verifications/${verificationId}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
    });

    if (!res.ok) {
      console.warn(
        `[Toden] HTTP ${res.status} for verification ${verificationId}`,
      );
      return null;
    }
    return await res.json();
  } catch (err: any) {
    console.warn("[Toden] Error:", err.message);
    return null;
  }
}

function sanitizeNameText(val?: string | null): string | null {
  if (!val || typeof val !== "string") return null;
  const cleaned = val
    .replace(/^middle\s+name\s+/i, "")
    .replace(/^date\s+of\s+/i, "")
    .replace(/^surname\s+/i, "")
    .replace(/^first\s+name\s+/i, "")
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

export const KYC_MIN_AGE_YEARS = 18;
export const KYC_UNDERAGE_REJECTION_REASON =
  "You must be at least 18 years old to verify your identity on Jumpa.";

/**
 * Parses a provider date-of-birth string (`YYYY-MM-DD`, `DD/MM/YYYY`, `DD-MM-YYYY`,
 * or ISO timestamp) and checks whether the person is younger than `minAge` years.
 */
export function checkMinimumKycAge(
  dateOfBirth: string | null | undefined,
  now: Date = new Date(),
  minAge: number = KYC_MIN_AGE_YEARS,
): { underAge: boolean; age: number | null } {
  if (!dateOfBirth || typeof dateOfBirth !== "string") {
    return { underAge: false, age: null };
  }
  const trimmed = dateOfBirth.trim();
  if (!trimmed) return { underAge: false, age: null };

  let year: number | null = null;
  let month: number | null = null;
  let day: number | null = null;

  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);

  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (dmyMatch) {
    day = Number(dmyMatch[1]);
    month = Number(dmyMatch[2]);
    year = Number(dmyMatch[3]);
  } else {
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      year = parsed.getUTCFullYear();
      month = parsed.getUTCMonth() + 1;
      day = parsed.getUTCDate();
    }
  }

  if (
    year === null ||
    month === null ||
    day === null ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return { underAge: false, age: null };
  }

  const curYear = now.getUTCFullYear();
  const curMonth = now.getUTCMonth() + 1;
  const curDay = now.getUTCDate();

  let age = curYear - year;
  if (curMonth < month || (curMonth === month && curDay < day)) {
    age -= 1;
  }

  return { underAge: age < minAge, age };
}

/**
 * Normalizes biodata returned from Toden verification results.
 */
export function parseTodenBiodata(data: any): IKycDetails {
  const resultObj = data?.result || data?.data || data || {};
  const firstName = sanitizeNameText(resultObj.firstName);
  const middleName = sanitizeNameText(resultObj.middleName);
  const lastName = sanitizeNameText(resultObj.lastName);

  let rawFullName = sanitizeNameText(resultObj.fullName);
  if (!rawFullName && (firstName || lastName)) {
    rawFullName = [firstName, middleName, lastName].filter(Boolean).join(" ");
  }

  return {
    firstName,
    middleName,
    lastName,
    fullName: rawFullName || null,
    dateOfBirth: resultObj.dateOfBirth || resultObj.dob || null,
    gender: resultObj.gender || null,
    phone: resultObj.phone || resultObj.phoneNumber || null,
    address: resultObj.address
      ? {
          street: resultObj.address.street || null,
          city: resultObj.address.city || null,
          state: resultObj.address.state || null,
          postalCode: resultObj.address.postalCode || null,
          country: resultObj.address.country || null,
        }
      : undefined,
    nationality: resultObj.nationality || resultObj.country || null,
    photoUrl: resultObj.photo || resultObj.photoUrl || null,
    dataMatch: Boolean(resultObj.dataMatch ?? true),
    facialMatchConfidence:
      typeof resultObj.facialMatch?.confidence === "number"
        ? resultObj.facialMatch.confidence
        : typeof resultObj.confidence === "number"
          ? resultObj.confidence
          : null,
  };
}

/** The parts of a Toden verdict that explain a decline; some arrive nested under `result`/`data`. */
type TodenVerdict =
  | {
      reason?: unknown;
      reasonCode?: unknown;
      message?: unknown;
      error?: unknown;
      result?: TodenVerdict;
      data?: TodenVerdict;
    }
  | null
  | undefined;

const KYC_ID_NOT_FOUND =
  "The ID number provided was not found. Please double-check your ID number and try again.";
const KYC_NIN_NOT_FOUND =
  "That NIN wasn't found in the government database. Check the number and try again. To confirm your NIN, dial *346# from the phone number linked to it.";
const KYC_GENERIC_FAILURE =
  "Identity verification could not be completed. Please review your details and try again.";

/**
 * What to tell the user when Toden declines or fails a verification: our own copy
 * for codes we can act on, then Toden's `reason` (written for end users), then a
 * read of its `message`/`error`.
 */
export function kycFailureMessage(
  data: TodenVerdict,
  idType?: string | null,
  httpStatus = 200,
): string {
  const body = data?.result || data?.data || data || {};
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

  if (httpStatus >= 500 || data?.error === "internal_error") {
    return "The verification service is momentarily busy. Please try submitting again in a moment.";
  }

  const code = text(data?.reasonCode) || text(body.reasonCode);
  if (code === "identity_not_found") {
    return idType === "nin" ? KYC_NIN_NOT_FOUND : KYC_ID_NOT_FOUND;
  }

  const reason = text(data?.reason) || text(body.reason);
  if (reason && reason.length <= 300 && !reason.includes("{")) return reason;

  const raw = text(data?.message) || text(data?.error);
  if (/facial|face|match|confidence/i.test(raw)) {
    return "Facial match could not be confirmed. Please take a clear, well-lit live selfie looking straight at the camera.";
  }
  if (httpStatus === 422 || /invalid|not found|id number|record|does not match/i.test(raw)) {
    return KYC_ID_NOT_FOUND;
  }
  if (raw && raw.length < 120 && !raw.includes("{")) return raw;
  return KYC_GENERIC_FAILURE;
}
