import type { Metadata } from "next";
import { BankSendView } from "@/components/send/bank/bank-send-view";
import { environment } from "@/lib/environment";

export const metadata: Metadata = { title: "Pay a bank account" };

interface PayBankPageProps {
  /** `?network=&asset=` opens the form on what to pay from. */
  searchParams: Promise<{ network?: string; asset?: string }>;
}

export default async function PayBankPage({ searchParams }: PayBankPageProps) {
  const { network, asset } = await searchParams;
  return (
    <BankSendView
      initialNetwork={network}
      initialAsset={asset}
      withdrawalsPaused={environment.NGN_WITHDRAWALS_PAUSED}
    />
  );
}
