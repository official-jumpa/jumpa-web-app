"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { ScanShell } from "@/components/send/scan/scan-shell";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import type { BankPrefill } from "@/lib/bank-prefill";

/** Camera and code reading load only once Scan is picked. */
const ScanStage = dynamic(
  () => import("@/components/send/scan/scan-stage").then((m) => m.ScanStage),
  { ssr: false },
);

const TABS = [
  { value: "scan", label: "Scan" },
  { value: "type", label: "Type it in" },
] as const;

export type EntryTab = (typeof TABS)[number]["value"];

/**
 * "Scan | Type it in" at the head of the bank and crypto flows. The form is
 * handed the switch to place; a scan that belongs to this flow comes back to it.
 */
export function SendEntry({
  initialTab = "type",
  onBack,
  onAccount,
  onWallet,
  children,
}: {
  initialTab?: EntryTab;
  onBack: () => void;
  onAccount?: (account: BankPrefill) => void;
  onWallet?: (address: string) => void;
  children: (toggle: ReactNode) => ReactNode;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<EntryTab>(initialTab);

  /** Back on the form as soon as the scanner has what it was opened for. */
  const taking = <T,>(take: ((value: T) => void) | undefined) =>
    take &&
    ((value: T) => {
      setTab("type");
      take(value);
    });

  if (tab === "type") {
    return children(
      <SegmentedToggle
        options={TABS}
        value={tab}
        onChange={setTab}
        variant="send"
        slide
      />,
    );
  }

  return (
    <ScanShell
      onBack={onBack}
      toggle={
        <SegmentedToggle
          options={TABS}
          value={tab}
          onChange={setTab}
          variant="scan"
          slide
        />
      }
    >
      <ScanStage
        onMyQr={() => router.push("/send/my-qr")}
        onAccount={taking(onAccount)}
        onWallet={taking(onWallet)}
      />
    </ScanShell>
  );
}
