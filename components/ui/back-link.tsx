"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { hasInAppHistory } from "@/lib/nav-history";

/** Clean left chevron for screen navigation — replaces the curved undo-style arrow. */
function BackChevron({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("relative z-10 -translate-x-[0.5px] shrink-0", className)}
    >
      <path
        d="M15 18L9 12L15 6"
        stroke="currentColor"
        strokeWidth="2.15"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Liquid-glass circular/pill surface matching Jumpa's floating tab bar:
 * frosted translucent white, top specular highlight, and soft violet-tinted depth.
 */
const GLASS_SURFACE =
  "tap relative isolate inline-flex items-center justify-center overflow-hidden rounded-full " +
  "bg-jumpa-white/78 backdrop-blur-xl backdrop-saturate-180 " +
  "border border-black/[0.06] " +
  "shadow-[0_6px_18px_rgba(23,12,46,0.08),0_1.5px_4px_rgba(23,12,46,0.04),inset_0_1.5px_0_rgba(255,255,255,0.95),inset_0_-1px_0_rgba(143,18,255,0.08)] " +
  "transition-[transform,background-color,box-shadow] duration-150 " +
  "hover:bg-jumpa-white/95 active:scale-92";

function GlassSheen() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-2 top-0.5 z-0 h-2 rounded-full bg-gradient-to-b from-white/95 to-transparent opacity-90"
    />
  );
}

const VARIANT_TONE = {
  arrow: "text-jumpa-black",
  round: "text-jumpa-primary-950",
  corner: "text-jumpa-primary-950",
} as const;

type BackVariant = keyof typeof VARIANT_TONE;

/**
 * Steps back through history, so a screen reachable from more than one place
 * returns to the one you came from. `href` renders as a real link and is what a
 * direct load — where there is nothing behind this screen — falls back to.
 */
export function BackLink({
  href,
  variant = "arrow",
  label,
}: {
  href: string;
  variant?: BackVariant;
  /** Word beside the glyph, as the transfer screens draw it. */
  label?: string;
}) {
  const router = useRouter();

  return (
    <Link
      prefetch
      href={href}
      aria-label={label ? undefined : "Go back"}
      onClick={(event) => {
        if (!hasInAppHistory()) return;
        event.preventDefault();
        router.back();
      }}
      className={cn(
        GLASS_SURFACE,
        VARIANT_TONE[variant],
        label ? "h-10 gap-1 pr-3.5 pl-2.5" : "size-10",
      )}
    >
      <GlassSheen />
      <BackChevron className="size-5" />
      {label ? (
        <span className="relative z-10 text-sm leading-4 font-medium">
          {label}
        </span>
      ) : null}
    </Link>
  );
}

/**
 * The back convention as a callback, for a close button that leaves the screen.
 * Pushing `href` instead would put the screen being left *ahead* of its own
 * parent, so the parent's own Back would return to it — a loop.
 */
export function useGoBack(href: string): () => void {
  const router = useRouter();

  return () => {
    if (hasInAppHistory()) router.back();
    else router.replace(href);
  };
}

/** Same liquid-glass chevron as `BackLink`, for stepping back inside a multi-stage screen. */
export function BackButton({
  onClick,
  variant = "arrow",
  label,
}: {
  onClick: () => void;
  variant?: BackVariant;
  /** Word beside the glyph, as the transfer screens draw it. */
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label ? undefined : "Go back"}
      className={cn(
        GLASS_SURFACE,
        VARIANT_TONE[variant],
        "cursor-pointer",
        label ? "h-10 gap-1 pr-3.5 pl-2.5" : "size-10",
      )}
    >
      <GlassSheen />
      <BackChevron className="size-5" />
      {label ? (
        <span className="relative z-10 text-sm leading-4 font-medium">
          {label}
        </span>
      ) : null}
    </button>
  );
}
