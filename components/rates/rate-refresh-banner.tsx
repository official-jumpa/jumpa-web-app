"use client";

import { useEffect, useState } from "react";
import { ClockIcon } from "@/components/ui/icons/clock";

const pad = (value: number) => String(value).padStart(2, "0");

/** Counts down to the next refresh. Ticks on its own, so the screen is not re-rendered each second. */
export function RateRefreshBanner({ refreshAt }: { refreshAt?: number }) {
  /** Seconds left; null until the first rates land. */
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!refreshAt) return;
    const tick = () =>
      setLeft(Math.max(0, Math.ceil((refreshAt - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [refreshAt]);

  const counting = left !== null && left > 0;

  return (
    <p className="flex h-11 items-center gap-2 rounded-pill bg-jumpa-primary-50 px-4 text-xs leading-4 font-medium text-jumpa-ink-muted">
      <ClockIcon className="size-4.5 shrink-0 text-jumpa-primary-600" />
      {counting
        ? "Rate refreshes in"
        : left === 0
          ? "Refreshing rates…"
          : "Getting live rates…"}
      {counting ? (
        <span
          role="timer"
          className="ml-auto text-sm leading-4 font-semibold text-jumpa-primary-600 tabular-nums"
        >
          {pad(Math.floor(left / 60))} : {pad(left % 60)}
        </span>
      ) : null}
    </p>
  );
}
