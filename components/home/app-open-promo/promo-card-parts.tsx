import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export const PROMO_ART = "/images/promo";

/** The 182×257 artboard. It scales as one piece, so sizes inside read as design px. */
export function PromoArtboard({
  background,
  children,
}: {
  background: string;
  children: ReactNode;
}) {
  return (
    <div className="frame-182 w-full">
      <div
        className={cn(
          "relative isolate h-257 w-182 overflow-hidden rounded-u-20",
          background,
        )}
      >
        {children}
      </div>
    </div>
  );
}

/** The pill every pop-up ends on; following it closes the pop-up. */
export function PromoCta({
  href,
  onClick,
  children,
}: {
  href: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className="tap absolute top-210 left-40 flex h-29 w-106 items-center justify-center rounded-pill bg-jumpa-primary-600 text-u-10.75/10 font-semibold tracking-jumpa-snug whitespace-nowrap text-jumpa-alt-400 active:scale-[0.97]"
    >
      {children}
    </Link>
  );
}

/** The soft purple glow; position and size come from `className`. */
export function PromoGlow({ className }: { className: string }) {
  return (
    <Image
      src={`${PROMO_ART}/savings-popup-glow.svg`}
      alt=""
      width={40}
      height={40}
      className={cn("pointer-events-none absolute", className)}
    />
  );
}

/** The confetti cluster; position, size and turn come from `className`. */
export function PromoShapes({ className }: { className: string }) {
  return (
    <Image
      src={`${PROMO_ART}/savings-popup-shapes.svg`}
      alt=""
      width={107}
      height={99}
      className={cn("pointer-events-none absolute max-w-none", className)}
    />
  );
}

/** The haze behind the referral pop-ups' artwork: a faint disc and two blurred patches. */
export function PromoHaze() {
  return (
    <>
      <span className="pointer-events-none absolute top-93 left-79 h-110 w-109 bg-jumpa-primary-30 blur-u-10" />
      <span className="pointer-events-none absolute top-55.75 -left-63.25 size-118.5 rounded-full bg-jumpa-primary-600/6" />
      <span className="pointer-events-none absolute top-85.25 -left-22.5 h-110 w-109 bg-jumpa-primary-30 blur-u-10" />
    </>
  );
}

/** Crisp transparent circular USD coin badge (no opaque background box). */
export function PromoUsdCoin({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={cn("pointer-events-none absolute", className)}
    >
      <defs>
        <linearGradient id="jumpaCoinOuter" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#B86BFF" />
          <stop offset="55%" stopColor="#7C14F5" />
          <stop offset="100%" stopColor="#4C0B9E" />
        </linearGradient>
        <linearGradient id="jumpaCoinInner" x1="14" y1="12" x2="50" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#EFE5FF" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill="url(#jumpaCoinOuter)" />
      <circle cx="32" cy="32" r="23.5" fill="url(#jumpaCoinInner)" />
      <circle
        cx="32"
        cy="32"
        r="21"
        stroke="#8F12FF"
        strokeOpacity="0.22"
        strokeWidth="1.5"
      />
      <path
        d="M33.6 19.5V22.2C36.8 22.6 39 24.4 39.3 27.1H35.5C35.2 25.8 34.1 25 32.3 25C30.3 25 29.1 25.9 29.1 27.2C29.1 28.5 30.2 29.2 32.8 29.8C36.7 30.7 39.6 32.1 39.6 35.8C39.6 38.9 37.3 41 33.6 41.5V44.5H30.8V41.5C27.2 41.1 24.7 39.1 24.4 36.1H28.3C28.6 37.6 30 38.6 32.2 38.6C34.4 38.6 35.7 37.7 35.7 36.2C35.7 34.8 34.6 34 31.8 33.3C27.9 32.4 25.2 31 25.2 27.5C25.2 24.6 27.4 22.6 30.8 22.2V19.5H33.6Z"
        fill="#7C14F5"
      />
    </svg>
  );
}
