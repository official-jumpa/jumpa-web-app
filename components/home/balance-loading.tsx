import { cn } from "@/lib/cn";

/** Holds the place of a balance that is still being read; the caller sizes and tints it. */
export function BalanceLoading({ className }: { className: string }) {
  return (
    <span className={cn("inline-block animate-pulse rounded-chip", className)}>
      <span className="sr-only">Loading balance</span>
    </span>
  );
}
