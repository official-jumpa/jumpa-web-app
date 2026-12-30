import type { Metadata } from "next";
import { ScanView } from "@/components/send/scan/scan-view";

export const metadata: Metadata = { title: "Scan QR code" };

/** `?tab=pay-me` opens on the user's own code. */
export default async function ScanPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  return <ScanView initialTab={tab === "pay-me" ? "pay-me" : "scan"} />;
}
