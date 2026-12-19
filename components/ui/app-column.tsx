"use client";

import type { ReactNode } from "react";
import { APP_COLUMN_ID } from "@/hooks/use-popover-boundary";

/**
 * The centred column every app screen sits in.
 * Navigation history tracking runs globally from `app/layout.tsx` (`NavHistoryTracker`).
 */
export function AppColumn({ children }: { children: ReactNode }) {
  return (
    <div
      id={APP_COLUMN_ID}
      className="mx-auto min-h-dvh w-full max-w-app bg-jumpa-white"
    >
      {children}
    </div>
  );
}
