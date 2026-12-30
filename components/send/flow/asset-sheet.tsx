"use client";

import { useState } from "react";
import { AssetRow } from "@/components/send/flow/asset-row";
import { SheetHeading } from "@/components/send/flow/sheet-heading";
import { SheetPortal } from "@/components/ui/sheet-portal";
import { cn } from "@/lib/cn";
import { ASSET_GROUPS } from "@/lib/jumpa-send";
import { SEND_OPTIONS, type SendOption } from "@/lib/send-assets";

type Kind = SendOption["kind"];

const kindOf = (code: string): Kind =>
  SEND_OPTIONS.find((option) => option.code === code)?.kind ?? "fiat";

/** Pick what to pay with. Both groups are listed; the open tab's comes first. */
export function AssetSheet({
  picked,
  live,
  onPick,
  onClose,
}: {
  picked: string;
  /** Codes this flow can send today; the rest are marked Soon. */
  live: readonly string[];
  onPick: (code: string) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Kind>(() => kindOf(picked));
  const groups =
    tab === ASSET_GROUPS[0].kind ? ASSET_GROUPS : [...ASSET_GROUPS].reverse();

  return (
    <SheetPortal look="assets" onClose={onClose} className="h-154">
      <div className="sticky top-8.5 z-10 -mx-4.5 bg-jumpa-white px-4.5">
        <SheetHeading title="Select Asset" onClose={onClose} />
        <div role="tablist" className="mt-4.5 grid grid-cols-2">
          {ASSET_GROUPS.map(({ kind, label }) => (
            <button
              key={kind}
              type="button"
              role="tab"
              aria-selected={tab === kind}
              onClick={() => setTab(kind)}
              className={cn(
                "tap pb-1.75 text-sm leading-4.5 font-semibold tracking-jumpa-tight transition-colors duration-300",
                tab === kind ? "text-jumpa-primary-600" : "text-jumpa-grey-450",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="h-0.5 overflow-clip rounded-pill bg-jumpa-neutral-250">
          <span
            aria-hidden="true"
            className={cn(
              "block h-full w-1/2 bg-jumpa-primary-600 transition-transform duration-300 ease-jumpa",
              tab === ASSET_GROUPS[0].kind ? "" : "translate-x-full",
            )}
          />
        </div>
      </div>

      {/* Keyed on the tab, so the lists fade in under the sliding rule. */}
      <div key={tab} className="flex animate-fade flex-col gap-5 pt-5.75">
        {groups.map(({ kind, label }) => (
          <section key={kind} className="flex flex-col gap-1.75">
            <h3 className="text-sm leading-4.5 font-semibold tracking-jumpa-tight text-jumpa-black">
              {label}
            </h3>
            <ul className="flex flex-col gap-2.75">
              {SEND_OPTIONS.filter((option) => option.kind === kind).map(
                (option) => (
                  <li key={option.code}>
                    <AssetRow
                      option={option}
                      picked={option.code === picked}
                      live={live.includes(option.code)}
                      onPick={() => onPick(option.code)}
                    />
                  </li>
                ),
              )}
            </ul>
          </section>
        ))}
      </div>
    </SheetPortal>
  );
}
