import { type NextRequest, NextResponse } from "next/server";
import {
  checkMinimumKycAge,
  finalizePendingKyc,
  getCachedKycRecord,
  getOrCreateKycRecord,
  KYC_UNDERAGE_REJECTION_REASON,
  resetKycDraft,
  saveKycSubmittedDetails,
  saveMissingPersonalDetails,
  setCachedKycRecord,
} from "@/lib/functions/kycFunctions";
import { requireAuth } from "@/lib/functions/permissionFunctions";
import { logUserActivity } from "@/lib/functions/userFunctions";
import { getEditablePersonalFields, isKycRecordVerified } from "@/lib/kyc";
import { handleExternalApiError } from "@/lib/utils/api-best-practices";
import {
  kycBackfillSchema,
  kycDetailsSchema,
} from "@/lib/validations/kyc.validation";
import { formatZodError } from "@/lib/validations/validation-helper";

/**
 * Projects a raw database KYC record into a client-safe DTO.
 * Never exposes `pendingOutcome` while in the 1-hour review cooldown.
 */
function toClientKycDto(record: any, includeDetails = false) {
  if (!record) {
    return {
      isCompleted: false,
      status: null,
      verificationId: null,
      idType: null,
      idNumber: null,
      docMediaId: null,
      docBackMediaId: null,
      docPhotoUrl: null,
      docBackPhotoUrl: null,
      selfieMediaId: null,
      stepsCompleted: {
        personalDetails: false,
        document: false,
        selfie: false,
        verification: false,
      },
      submittedDetails: null,
      rejectionReason: null,
      submittedAt: null,
      resolveAt: null,
      livenessPassed: false,
      ...(includeDetails ? { details: null } : {}),
    };
  }

  const isCompleted = Boolean(
    record.isCompleted ||
      record.status === "approved" ||
      record.status === "verified" ||
      record.stage === "completed"
  );

  const baseDto: Record<string, any> = {
    isCompleted,
    status: record.status || null,
    verificationId: record.verificationId || null,
    idType: record.idType || null,
    idNumber: record.idNumber || null,
    docMediaId: record.docMediaId || null,
    docBackMediaId: record.docBackMediaId || null,
    docPhotoUrl: record.docPhotoUrl || null,
    docBackPhotoUrl: record.docBackPhotoUrl || null,
    selfieMediaId: record.selfieMediaId || null,
    stepsCompleted: {
      personalDetails: Boolean(record.stepsCompleted?.personalDetails),
      document: Boolean(record.stepsCompleted?.document),
      selfie: Boolean(record.stepsCompleted?.selfie),
      verification: Boolean(record.stepsCompleted?.verification),
    },
    submittedDetails: record.submittedDetails
      ? {
          firstName: record.submittedDetails.firstName || null,
          lastName: record.submittedDetails.lastName || null,
          dateOfBirth: record.submittedDetails.dateOfBirth || null,
          address: record.submittedDetails.address
            ? {
                street: record.submittedDetails.address.street || null,
                city: record.submittedDetails.address.city || null,
                state: record.submittedDetails.address.state || null,
                postalCode: record.submittedDetails.address.postalCode || null,
              }
            : null,
        }
      : null,
    rejectionReason: record.status === "pending" ? null : record.rejectionReason || null,
    submittedAt: record.submittedAt
      ? new Date(record.submittedAt).toISOString()
      : null,
    resolveAt:
      record.status === "pending" && record.resolveAt
        ? new Date(record.resolveAt).toISOString()
        : null,
    livenessPassed: Boolean(record.liveness?.passed),
  };

  if (includeDetails) {
    baseDto.details = record.details
      ? {
          firstName: record.details.firstName || null,
          middleName: record.details.middleName || null,
          lastName: record.details.lastName || null,
          fullName: record.details.fullName || null,
          dateOfBirth: record.details.dateOfBirth || null,
          gender: record.details.gender || null,
          phone: record.details.phone || null,
          address: record.details.address || null,
          nationality: record.details.nationality || null,
        }
      : null;
  }

  return baseDto;
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth({
      rateLimit: { tier: "low", action: "kyc_status" },
    });
    if (!auth.ok) return auth.response;

    const includeDetails = req.nextUrl.searchParams.get("fields") === "details";
    const bypassCache = req.nextUrl.searchParams.get("refresh") === "true";
    if (!bypassCache) {
      const cached = await getCachedKycRecord(auth.userId);
      if (cached && (cached.isCompleted || cached.status === "approved")) {
        return NextResponse.json(toClientKycDto(cached, includeDetails), { status: 200 });
      }
    }

    let kycRecord = await getOrCreateKycRecord(auth.userId);

    // Finalize pending verification only once the 1-hour cooldown (`resolveAt`) has elapsed
    if (kycRecord.status === "pending" || kycRecord.stage === "verifying") {
      const finalized = await finalizePendingKyc(auth.userId);
      if (finalized) {
        kycRecord = finalized;
      }
    }

    setCachedKycRecord(auth.userId, kycRecord);

    return NextResponse.json(toClientKycDto(kycRecord, includeDetails), { status: 200 });
  } catch (error: any) {
    return handleExternalApiError({
      provider: "Toden",
      action: "status",
      status: 500,
      rawError: error,
      customMessage: "Unable to retrieve identity verification status at this time.",
    });
  }
}

/**
 * PATCH /api/v1/kyc
 * Saves Step 1 personal details (name, date of birth, residential address) to KYCSchema.
 */
export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireAuth({
      rateLimit: { tier: "medium", action: "kyc_details" },
    });
    if (!auth.ok) return auth.response;

    const current = await getOrCreateKycRecord(auth.userId);
    const editable = getEditablePersonalFields(current);
    if (editable.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Verification details cannot be edited right now",
        },
        { status: 409 },
      );
    }

    const body = await req.json().catch(() => ({}));

    // Verified user: fill-once. Only the empty fields are written, and every one of them is required.
    if (isKycRecordVerified(current)) {
      const parsed = kycBackfillSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(formatZodError(parsed.error), { status: 400 });
      }
      const missing = editable.filter((field) => !parsed.data[field]);
      if (missing.length > 0) {
        return NextResponse.json(
          { error: "Complete all the missing details to continue", missing },
          { status: 400 },
        );
      }
      if (editable.includes("dateOfBirth")) {
        const ageCheck = checkMinimumKycAge(parsed.data.dateOfBirth as string);
        if (ageCheck.underAge) {
          return NextResponse.json(
            { error: KYC_UNDERAGE_REJECTION_REASON },
            { status: 400 },
          );
        }
      }

      const saved = await saveMissingPersonalDetails(auth.userId, {
        firstName: parsed.data.firstName ?? "",
        lastName: parsed.data.lastName ?? "",
        dateOfBirth: parsed.data.dateOfBirth ?? "",
        street: parsed.data.street ?? "",
        city: parsed.data.city ?? "",
        state: parsed.data.state ?? "",
        postalCode: parsed.data.postalCode ?? "",
      });
      if (!saved) {
        return NextResponse.json(
          {
            success: false,
            error: "Verification details cannot be edited right now",
          },
          { status: 409 },
        );
      }
      logUserActivity({
        userId: auth.userId,
        action: "KYC_STAGE_UPDATED",
        details: { stage: "personal_details_backfill" },
        req,
      }).catch(() => {});

      return NextResponse.json(
        { success: true, kyc: toClientKycDto(saved) },
        { status: 200 },
      );
    }

    const parsed = kycDetailsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(formatZodError(parsed.error), { status: 400 });
    }

    const ageCheck = checkMinimumKycAge(parsed.data.dateOfBirth);
    if (ageCheck.underAge) {
      return NextResponse.json(
        { error: KYC_UNDERAGE_REJECTION_REASON },
        { status: 400 },
      );
    }

    const updated = await saveKycSubmittedDetails(auth.userId, {
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
      dateOfBirth: parsed.data.dateOfBirth,
      address: {
        street: parsed.data.street,
        city: parsed.data.city,
        state: parsed.data.state,
        postalCode: parsed.data.postalCode,
      },
    });

    logUserActivity({
      userId: auth.userId,
      action: "KYC_STAGE_UPDATED",
      details: { stage: "personal_details" },
      req,
    }).catch(() => {});

    return NextResponse.json(
      { success: true, kyc: toClientKycDto(updated) },
      { status: 200 },
    );
  } catch (error: any) {
    return handleExternalApiError({
      provider: "Toden",
      action: "details",
      status: 500,
      rawError: error,
      customMessage: "Unable to save personal details right now",
    });
  }
}

/**
 * DELETE /api/v1/kyc
 * Clears an in-progress KYC draft (media IDs, ID number, and flow stage)
 * when a user leaves verification to start over from scratch.
 */
export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireAuth({
      rateLimit: { tier: "medium", action: "kyc_reset" },
    });
    if (!auth.ok) return auth.response;

    const current = await getOrCreateKycRecord(auth.userId);
    if (current.status === "pending") {
      return NextResponse.json(
        {
          success: false,
          error: "Verification is currently under review and cannot be reset.",
        },
        { status: 409 },
      );
    }

    const cleared = await resetKycDraft(auth.userId);
    logUserActivity({
      userId: auth.userId,
      action: "KYC_RESET",
      details: { cleared },
      req,
    }).catch(() => {});
    return NextResponse.json(
      { success: true, cleared, message: "KYC draft media IDs cleared." },
      { status: 200 },
    );
  } catch (error: any) {
    return handleExternalApiError({
      provider: "Toden",
      action: "status",
      status: 500,
      rawError: error,
      customMessage: "Unable to clear KYC draft at this time.",
    });
  }
}
