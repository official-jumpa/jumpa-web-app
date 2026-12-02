import type { Metadata } from "next";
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
              record.stage === "completed",
          ),
          status: record.status || null,
          verificationId: record.verificationId || null,
          docMediaId: record.docMediaId || null,
          selfieMediaId: record.selfieMediaId || null,
          idNumber: record.idNumber || null,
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

  return <KycView initialKycData={initialKycData} />;
}
