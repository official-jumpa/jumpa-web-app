import type { ReactNode } from "react";
import { BackDisc } from "@/components/send/flow/back-disc";
import { cn } from "@/lib/cn";

const BACKDROP = {
  scan: "bg-jumpa-scan",
  myQr: "bg-[image:var(--gradient-jumpa-pay-me)]",
} as const;

/** Full-height frame of the scanner and of My QR: back button on top, content under it. */
export function ScanShell({
  onBack,
  toggle,
  backdrop = "scan",
  children,
}: {
  onBack: () => void;
  /** "Scan | Type it in", centred beside the back button. */
  toggle?: ReactNode;
  backdrop?: keyof typeof BACKDROP;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "relative isolate flex h-dvh min-h-130 flex-col overflow-hidden",
        BACKDROP[backdrop],
      )}
    >
      <header className="relative z-10 shrink-0 px-4 pt-[calc(env(safe-area-inset-top)+1.3125rem)]">
        <div className="flex h-11 justify-center">
          <div className="absolute left-4">
            <BackDisc tone="dark" onClick={onBack} />
          </div>
          {toggle}
        </div>
      </header>
      {children}
    </div>
  );
}
