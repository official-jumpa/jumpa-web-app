"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { ScanShell } from "@/components/send/scan/scan-shell";
import { useGoBack } from "@/components/ui/back-link";

/** Draws the code on a canvas from live colour tokens, so only the browser can render it. */
const PayMe = dynamic(
  () => import("@/components/send/pay-me/pay-me").then((m) => m.PayMe),
  { ssr: false },
);

/** The user's own code, opened from My QR on the scanner. */
export function MyQrView() {
  const router = useRouter();
  const goBack = useGoBack("/home");

  return (
    <ScanShell backdrop="myQr" onBack={goBack}>
      <PayMe onScan={() => router.replace("/send/scan")} />
    </ScanShell>
  );
}
