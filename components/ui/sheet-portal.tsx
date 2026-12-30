"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "@/components/i18n/locale-provider";
import { useScrollLock } from "@/hooks/use-scroll-lock";
import { useSheetDrag } from "@/hooks/use-sheet-drag";
import { cn } from "@/lib/cn";
import { COMMON_TEXT } from "@/lib/i18n/common";

/**
 * `account` is the delete-account sheet: ink scrim, small lavender handle, wider gutter.
 * `picker` is the country list: lighter scrim, 28px corners and no drawn handle; its top
 * strip still drags.
 * `list`, `assets`, `found`, `recipient` and `flow` are the scan, bank and crypto send sheets;
 * `flow` holds the amount and PIN steps and scales down to keep its keypad in view.
 */
const LOOK = {
  default: {
    scrim: "bg-jumpa-black/60",
    radius: "rounded-t-[32px]",
    panel:
      "max-h-[90dvh] px-4.5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]",
    strip: "-mx-4.5 px-4.5 pt-4 pb-3",
    handle: "h-1.5 w-30 bg-jumpa-neutral-75",
  },
  /** `default` with a darker, clearly visible grab handle. */
  chooser: {
    scrim: "bg-jumpa-black/60",
    radius: "rounded-t-[32px]",
    panel:
      "max-h-[90dvh] px-4.5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]",
    strip: "-mx-4.5 px-4.5 pt-4 pb-3",
    handle: "h-1.5 w-30 bg-jumpa-neutral-265",
  },
  account: {
    scrim: "bg-jumpa-ink/55",
    radius: "rounded-t-[32px]",
    panel: "max-h-[90dvh] px-5.5 pb-[calc(env(safe-area-inset-bottom)+2.5rem)]",
    strip: "-mx-5.5 px-5.5 pt-3.5 pb-3.5",
    handle: "h-1.25 w-10 bg-jumpa-lavender-200",
  },
  picker: {
    scrim: "bg-jumpa-ink/45",
    radius: "rounded-t-[28px]",
    panel: "max-h-[90dvh] px-4.5 pb-[max(1.5rem,env(safe-area-inset-bottom))]",
    strip: "-mx-4.5 h-6",
    handle: null,
  },
  list: {
    scrim: "bg-jumpa-plum-900/50",
    radius: "rounded-t-dock",
    panel:
      "max-h-[90dvh] px-6.25 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]",
    strip: "-mx-6.25 h-8.5 pt-2.5",
    handle: "h-1.5 w-30 bg-jumpa-neutral-75",
  },
  /** `list` with the tighter gutter its bordered rows need. */
  assets: {
    scrim: "bg-jumpa-plum-900/50",
    radius: "rounded-t-dock",
    panel: "max-h-[90dvh] px-4.5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]",
    strip: "-mx-4.5 h-8.5 pt-2.5",
    handle: "h-1.5 w-30 bg-jumpa-neutral-75",
  },
  found: {
    scrim: "bg-jumpa-plum-900/50",
    radius: "rounded-t-dock",
    panel:
      "max-h-[90dvh] px-6.25 pb-[calc(env(safe-area-inset-bottom)+2.5rem)]",
    strip: "-mx-6.25 h-7.5 pt-2.5",
    handle: "h-1.25 w-15 bg-jumpa-lavender-225",
  },
  recipient: {
    scrim: "bg-jumpa-black/35",
    radius: "rounded-t-brim",
    panel:
      "max-h-[90dvh] px-5 pb-[max(3.125rem,calc(env(safe-area-inset-bottom)+1rem))]",
    strip: "-mx-5 h-7.5",
    handle: null,
  },
  flow: {
    scrim: "bg-jumpa-plum-900/50",
    radius: "rounded-t-dock",
    // The keypad panel's own padding clears the home indicator.
    panel: "fit-h-200 max-h-dvh px-2.5 pb-3.5",
    strip: "-mx-2.5 h-7.5 pt-2.5",
    handle: "h-1.5 w-30 bg-jumpa-neutral-75",
  },
} as const;

/**
 * Bottom sheet raised from inside a screen. Portalled to the body because the
 * transfer screens set their own stacking contexts — a sheet rendered in place
 * paints under the nav no matter its z-index. Escape, the scrim and a downward
 * drag all close it.
 */
export function SheetPortal({
  onClose,
  look = "default",
  className,
  zIndexClass = "z-50",
  children,
}: {
  onClose: () => void;
  look?: keyof typeof LOOK;
  className?: string;
  zIndexClass?: string;
  children: ReactNode;
}) {
  const { controls } = useTranslations(COMMON_TEXT);
  const style = LOOK[look];
  const drag = useSheetDrag(onClose);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useScrollLock(true);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!mounted) return null;

  return createPortal(
    <div
      className={cn(
        "fixed inset-0 mx-auto flex max-w-app items-end",
        zIndexClass,
      )}
    >
      <button
        type="button"
        aria-label={controls.dismiss}
        onClick={onClose}
        ref={drag.scrimRef}
        className={`absolute inset-0 animate-fade cursor-default ${style.scrim}`}
      />

      {/* max-h so a long sheet scrolls inside itself instead of off the screen. */}
      <div
        role="dialog"
        aria-modal="true"
        {...drag.panelProps}
        className={cn(
          "relative w-full animate-sheet-up overflow-y-auto overscroll-contain rounded-b-none border-t border-jumpa-black/5 bg-jumpa-white pt-0 shadow-2xl",
          style.radius,
          style.panel,
          className,
        )}
      >
        {/* The grab strip reaches the panel's own edges so the handle is easy to
            catch, and sticks so a scrolled sheet keeps it. It owns the panel's
            top padding, which is what holds the design's spacing exactly. */}
        <div
          {...drag.handleProps}
          className={`sticky top-0 z-10 flex touch-none cursor-grab items-start justify-center bg-jumpa-white active:cursor-grabbing ${style.radius} ${style.strip}`}
        >
          {style.handle ? (
            <span
              aria-hidden="true"
              className={`block rounded-pill ${style.handle}`}
            />
          ) : null}
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
