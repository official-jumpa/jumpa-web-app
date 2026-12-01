import { type NextRequest, NextResponse } from "next/server";
import {
  finalizePendingKyc,
  getCachedKycRecord,
  getOrCreateKycRecord,
  resetKycDraft,
  setCachedKycRecord,
} from "@/lib/functions/kycFunctions";
import { requireAuth } from "@/lib/functions/permissionFunctions";
import { handleExternalApiError } from "@/lib/utils/api-best-practices";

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
      docMediaId: null,
      selfieMediaId: null,
      rejectionReason: null,
      submittedAt: null,
      resolveAt: null,
      livenessPassed: false,
      ...(includeDetails ? { idType: null, idNumber: null, details: null } : {}),
    };
  }

  const isCompleted = Boolean(
    record.isCompleted ||
      record.status === "approved" ||
      record.stage === "completed"
  );

  const baseDto: Record<string, any> = {
    isCompleted,
    status: record.status || null,
    verificationId: record.verificationId || null,
    docMediaId: record.docMediaId || null,
    selfieMediaId: record.selfieMediaId || null,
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
    baseDto.idType = record.idType || null;
    baseDto.idNumber = record.idNumber || null;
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
      provider: "Myaza",
      action: "status",
      status: 500,
      rawError: error,
      customMessage: "Unable to retrieve identity verification status at this time.",
    });
  }
}

/**
 * DELETE /api/v1/kyc
 * Clears an in-progress KYC draft (media IDs, ID number, and flow stage)
 * when a user leaves verification to start over from scratch.
 */
export async function DELETE() {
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
    return NextResponse.json(
      { success: true, cleared, message: "KYC draft media IDs cleared." },
      { status: 200 },
    );
  } catch (error: any) {
    return handleExternalApiError({
      provider: "Myaza",
      action: "status",
      status: 500,
      rawError: error,
      customMessage: "Unable to clear KYC draft at this time.",
    });
  }
}
