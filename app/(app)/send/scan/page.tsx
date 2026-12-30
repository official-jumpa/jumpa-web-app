import type { Metadata } from "next";
import { BankSendView } from "@/components/send/bank/bank-send-view";
import { environment } from "@/lib/environment";

export const metadata: Metadata = { title: "Scan QR code" };

/** Pay a bank account, opened on the scanner; "Type it in" is the same form as `/send/bank`. */
export default function ScanPage() {
  return (
    <BankSendView
      initialTab="scan"
      withdrawalsPaused={environment.NGN_WITHDRAWALS_PAUSED}
    />
  );
}
