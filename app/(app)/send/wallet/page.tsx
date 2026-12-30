import type { Metadata } from "next";
import { CryptoSendView } from "@/components/send/wallet/crypto-send-view";

export const metadata: Metadata = { title: "Send crypto" };

interface SendCryptoPageProps {
  /** `?address=` is how `/send/scan` hands a scanned code back. */
  searchParams: Promise<{ address?: string }>;
}

export default async function SendCryptoPage({
  searchParams,
}: SendCryptoPageProps) {
  const { address } = await searchParams;
  return <CryptoSendView initialAddress={address} />;
}
