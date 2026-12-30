"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { ScanShell } from "@/components/send/scan/scan-shell";
import { ScanStage } from "@/components/send/scan/scan-stage";
import { useGoBack } from "@/components/ui/back-link";

/** Code drawing is only needed on its own tab, so it loads when that opens. */
const PayMe = dynamic(
  () => import("@/components/send/pay-me/pay-me").then((m) => m.PayMe),
  { ssr: false },
);

const TABS = [
  { value: "scan", label: "Scan" },
  { value: "pay-me", label: "Pay Me" },
] as const;

export type ScanTab = (typeof TABS)[number]["value"];

/** Jumpa QR pay: scan someone's code, or show your own. */
export function ScanView({ initialTab = "scan" }: { initialTab?: ScanTab }) {
  const goBack = useGoBack("/home");
  const [tab, setTab] = useState<ScanTab>(initialTab);

  return (
    <ScanShell
      tabs={TABS}
      tab={tab}
      onTab={setTab}
      onBack={goBack}
      payMe={tab === "pay-me"}
    >
      {tab === "scan" ? (
        <ScanStage onMyQr={() => setTab("pay-me")} />
      ) : (
        <PayMe onScan={() => setTab("scan")} />
      )}
    </ScanShell>
  );
}
