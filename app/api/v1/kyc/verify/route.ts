import crypto from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { verifyKycDocumentWithGemini } from "@/lib/ai/kyc-verify";
import { environment } from "@/lib/environment";
import {
  checkMinimumKycAge,
  completeKycVerification,
  getOrCreateKycRecord,
  KYC_UNDERAGE_REJECTION_REASON,
  syncKycToUserProfile,
} from "@/lib/functions/kycFunctions";
import { requireAuth } from "@/lib/functions/permissionFunctions";
import { logUserActivity } from "@/lib/functions/userFunctions";
import { handleExternalApiError } from "@/lib/utils/api-best-practices";
import { kycVerifySchema } from "@/lib/validations/kyc.validation";
import { formatZodError } from "@/lib/validations/validation-helper";
import { KYCSchema } from "@/models/KYCSchema";

const DEFAULT_SANDBOX_IDS = new Set([
  "00000000001",
  "00000000002",
  "00000000004",
  "TST00000001",
  "TST00000002",
  "TST00000007",
  "A00000001",
  "A00000002",
  "A00000007",
]);

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth({
      rateLimit: { tier: "medium", action: "kyc_verify" },
    });
    if (!auth.ok) return auth.response;
    const userId = auth.userId;

    const body = await req.json().catch(() => ({}));
    const validation = kycVerifySchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(formatZodError(validation.error), {
        status: 400,
      });
    }

    const {
      idType,
      idNumber,
      docMediaId,
      docBackMediaId,
      selfieMediaId,
    } = validation.data;

    if (!docMediaId) {
      return NextResponse.json(
        { error: "Please upload a clear photo of your ID document before continuing." },
        { status: 400 },
      );
    }

    if (!selfieMediaId) {
      return NextResponse.json(
        { error: "Please capture your live selfie before completing verification." },
        { status: 400 },
      );
    }

    const rawIdNumber = (idNumber || "").trim();
    if (!rawIdNumber) {
      return NextResponse.json(
        { error: "Valid document or identification number is required." },
        { status: 400 },
      );
    }

    if (environment.IS_PRODUCTION && DEFAULT_SANDBOX_IDS.has(rawIdNumber)) {
      return NextResponse.json(
        { error: "Please provide your real ID number." },
        { status: 400 },
      );
    }

    const kycRecord = await getOrCreateKycRecord(userId);

    // Hard server-side gate: require AI liveness check bound to this exact selfieMediaId
    if (environment.KYC_AI_LIVENESS_ENABLED) {
      const livenessOk =
        kycRecord.liveness?.passed === true &&
        kycRecord.liveness?.selfieMediaId === selfieMediaId;
      if (!livenessOk) {
        return NextResponse.json(
          {
            error:
              "Please complete the live liveness video check before submitting for verification.",
            code: "LIVENESS_REQUIRED",
          },
          { status: 400 },
        );
      }
    }

    if (!kycRecord.docPhotoUrl || !kycRecord.selfiePhotoUrl) {
      return NextResponse.json(
        {
          error:
            "Your uploaded ID photo or selfie has expired. Please upload your ID photo and complete the liveness check again.",
        },
        { status: 400 },
      );
    }

    const attemptCount = (kycRecord.attemptCount || 0) + 1;
    await KYCSchema.updateOne(
      { userId },
      {
        $set: {
          attemptCount,
          idType,
          idNumber: rawIdNumber,
          docMediaId,
          ...(docBackMediaId ? { docBackMediaId } : {}),
          selfieMediaId,
        },
      },
    );

    const verificationId = `ver_gem_${crypto.randomBytes(8).toString("hex")}`;

    console.log(
      `[KYC Verify] Step 1/5: Starting Gemini verification for userId=${userId} idType=${idType} docMediaId=${docMediaId} selfieMediaId=${selfieMediaId} verificationId=${verificationId}`,
    );
    console.log(
      `[KYC Verify] Step 2/5: Loaded stored photos docPhotoUrl=${kycRecord.docPhotoUrl} selfiePhotoUrl=${kycRecord.selfiePhotoUrl}`,
    );

    // ── Gemini Vision KYC Verification (ID OCR + >=80% Facial Match + 18+ Age Gate)
    const geminiResult = await verifyKycDocumentWithGemini({
      idType,
      submittedIdNumber: rawIdNumber,
      documentDataUrl: kycRecord.docPhotoUrl,
      selfieDataUrl: kycRecord.selfiePhotoUrl,
    });

    console.log("[KYC Verify] Step 3/5: Gemini decision:", {
      approved: geminiResult.approved,
      facialMatchConfidence: geminiResult.facialMatchConfidence,
      reason: geminiResult.reason,
      userMessage: geminiResult.userMessage,
      details: geminiResult.details,
    });

    if (!geminiResult.approved || !geminiResult.details) {
      const rejectionReason =
        geminiResult.userMessage ||
        "Identity verification could not be completed. Please review your details and try again.";

      console.log(
        `[KYC Verify] Step 4/5: Marking KYC FAILED for ${userId}: ${rejectionReason}`,
      );

      await completeKycVerification(userId, {
        verificationId,
        provider: "gemini",
        status: "failed",
        isCompleted: false,
        stage: "failed",
        details: geminiResult.details,
        rejectionReason,
        rawResponse: geminiResult.verdict
          ? (geminiResult.verdict as unknown as Record<string, unknown>)
          : { reason: geminiResult.reason, error: geminiResult.error },
      });

      logUserActivity({
        userId,
        action: "KYC_SUBMITTED",
        details: {
          verificationId,
          provider: "gemini",
          idType,
          status: "failed",
          facialMatchConfidence: geminiResult.facialMatchConfidence,
          reason: geminiResult.reason,
        },
        req,
      }).catch(() => {});

      return NextResponse.json({ error: rejectionReason }, { status: 422 });
    }

    const verifiedDetails = geminiResult.details;
    const ageCheck = checkMinimumKycAge(verifiedDetails.dateOfBirth);
    console.log(
      `[KYC Verify] Step 4/5: Age check for ${userId}: dob=${verifiedDetails.dateOfBirth ?? "null"} age=${ageCheck.age ?? "unknown"} underAge=${ageCheck.underAge}`,
    );

    if (ageCheck.underAge) {
      console.log(
        `[KYC Verify] Step 5/5: Rejecting underage applicant ${userId} (age=${ageCheck.age})`,
      );
      await completeKycVerification(userId, {
        verificationId,
        provider: "gemini",
        status: "failed",
        isCompleted: false,
        stage: "failed",
        details: verifiedDetails,
        rejectionReason: KYC_UNDERAGE_REJECTION_REASON,
        rawResponse: geminiResult.verdict
          ? (geminiResult.verdict as unknown as Record<string, unknown>)
          : null,
      });

      logUserActivity({
        userId,
        action: "KYC_SUBMITTED",
        details: {
          verificationId,
          provider: "gemini",
          idType,
          status: "failed",
          reason: "underage",
          age: ageCheck.age,
        },
        req,
      }).catch(() => {});

      return NextResponse.json(
        {
          success: false,
          status: "failed",
          error: KYC_UNDERAGE_REJECTION_REASON,
        },
        { status: 400 },
      );
    }

    const finalIdNumber = geminiResult.extractedIdNumber || rawIdNumber;

    await completeKycVerification(userId, {
      verificationId,
      provider: "gemini",
      idNumber: finalIdNumber,
      status: "approved",
      isCompleted: true,
      stage: "completed",
      details: verifiedDetails,
      rawResponse: geminiResult.verdict
        ? (geminiResult.verdict as unknown as Record<string, unknown>)
        : null,
    });

    await syncKycToUserProfile(userId, verifiedDetails);

    console.log(
      `[KYC Verify] Step 5/5: APPROVED & saved to KYCSchema + User profile for ${userId} (verificationId=${verificationId}, match=${geminiResult.facialMatchConfidence}%, name=${verifiedDetails.fullName ?? "-"})`,
    );

    logUserActivity({
      userId,
      action: "KYC_SUBMITTED",
      details: {
        verificationId,
        provider: "gemini",
        idType,
        status: "approved",
        facialMatchConfidence: geminiResult.facialMatchConfidence,
      },
      req,
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      isCompleted: true,
      status: "approved",
      verificationId,
      message: "Identity verified successfully!",
    });

    /* [TODEN_DISABLED] Re-enable when switching back to Toden (Myaza Trust) verification API
    const apiKey =
      environment.MYAZA_TRUST_SECRET_KEY || environment.MYAZA_TRUST_SANDBOX_KEY;
    const baseUrl = environment.MYAZA_TRUST_BASE_URL;
    if (!apiKey || !baseUrl) {
      console.error("[Myaza] Missing API credentials");
      return NextResponse.json(
        { error: "Identity verification service is temporarily unavailable." },
        { status: 503 },
      );
    }
    const MYAZA_TYPE_MAP: Record<string, string> = {
      nin: "nin",
      licence: "drivers-license",
      passport: "passport",
    };
    const myazaIdType = MYAZA_TYPE_MAP[idType] || idType;
    const requestId = `kyc_${userId}_${attemptCount}`;
    const mediaIdsPayload: Record<string, string> = { selfie: selfieMediaId };
    if (idType !== "nin") {
      if (docMediaId) mediaIdsPayload.documentFront = docMediaId;
      if (docBackMediaId) mediaIdsPayload.documentBack = docBackMediaId;
    }
    const verifyPayload = {
      country: "NG",
      idType: myazaIdType,
      idNumber: rawIdNumber,
      externalUserId: userId,
      mediaIds: mediaIdsPayload,
      metadata: { source: "jumpa_web_kyc", requestId },
    };
    const response = await fetch(`${baseUrl}/verify`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(verifyPayload),
      signal: AbortSignal.timeout(15000),
    });
    */
  } catch (error: any) {
    return handleExternalApiError({
      provider: "GeminiKYC",
      action: "verify",
      status: 500,
      rawError: error,
      customMessage: "An unexpected error occurred during verification. Please try again.",
    });
  }
}
