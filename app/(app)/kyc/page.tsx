import type { Metadata } from "next";
import { Suspense } from "react";
import { getCachedAuthSession } from "@/lib/functions/permissionFunctions";
import {
  finalizePendingKyc,
  getKycRecordByUserId,
} from "@/lib/functions/kycFunctions";
import { KycView, type InitialKycData } from "@/components/kyc/kyc-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Identity Verification",
};

export default async function KycPage() {
  let initialKycData: InitialKycData | null = null;

  try {
    const session = await getCachedAuthSession();
    if (session?.user?.id) {
      let record = await getKycRecordByUserId(session.user.id);
      if (record && (record.status === "pending" || record.stage === "verifying")) {
        const finalized = await finalizePendingKyc(session.user.id);
        if (finalized) record = finalized;
      }
      if (record) {
        initialKycData = {
          isCompleted: Boolean(
            record.isCompleted ||
              record.status === "approved" ||
              record.status === "verified" ||
              record.stage === "completed",
          ),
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
                      postalCode:
                        record.submittedDetails.address.postalCode || null,
                    }
                  : undefined,
              }
            : null,
          rejectionReason:
            record.status === "pending" ? null : record.rejectionReason || null,
          resolveAt:
            record.status === "pending" && record.resolveAt
              ? new Date(record.resolveAt).toISOString()
              : null,
        };
      }
    }
  } catch (err) {
    console.warn("[KycPage]", err);
  }

  return (
    <Suspense fallback={<div className="min-h-dvh bg-jumpa-white" />}>
      <KycView initialKycData={initialKycData} />
    </Suspense>
  );
}
