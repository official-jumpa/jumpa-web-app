import type { ReactNode } from "react";
import { BackDisc } from "@/components/send/flow/back-disc";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { cn } from "@/lib/cn";

/** Dark full-height frame of the scanner: back button and switch on top, camera under it. */
export function ScanShell<T extends string>({
  tabs,
  tab,
  onTab,
  onBack,
  look = "scan",
  payMe = false,
  children,
}: {
  tabs: readonly { value: T; label: string }[];
  tab: T;
  onTab: (tab: T) => void;
  onBack: () => void;
  /** How the switch is lettered: the main scanner, or one opened from a send form. */
  look?: "scan" | "sendScan";
  /** Swaps the dark backdrop for the purple one behind the Pay Me card. */
  payMe?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="relative isolate flex h-dvh min-h-130 flex-col overflow-hidden bg-jumpa-scan">
      {/* Always mounted, so changing tab cross-fades the two backdrops. */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 -z-10 bg-[image:var(--gradient-jumpa-pay-me)] transition-opacity duration-500 ease-jumpa",
          payMe ? "opacity-100" : "opacity-0",
        )}
      />
      <header className="relative z-10 flex shrink-0 justify-center px-4 pt-[calc(env(safe-area-inset-top)+1.3125rem)]">
        <div className="absolute left-4">
          <BackDisc tone="dark" onClick={onBack} />
        </div>
        <SegmentedToggle
          options={tabs}
          value={tab}
          onChange={onTab}
          variant={look}
          slide
        />
      </header>
      {children}
    </div>
  );
}
