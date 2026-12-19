"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { forceReleaseScrollLock } from "@/hooks/use-scroll-lock";
import { recordVisit } from "@/lib/nav-history";

function TrackerInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams?.toString() ?? "";

  useEffect(() => {
    const fullUrl = search ? `${pathname}?${search}` : pathname;
    recordVisit(fullUrl);
    forceReleaseScrollLock();
  }, [pathname, search]);

  return null;
}

/** Mounted once in root layout so every route group ((app), (auth), (legal), etc.) is tracked. */
export function NavHistoryTracker() {
  return (
    <Suspense fallback={null}>
      <TrackerInner />
    </Suspense>
  );
}
