"use client";

import { type ReactNode, useContext } from "react";
import { cn } from "@/lib/cn";
import { CarouselProgressContext, slideOffset } from "./carousel-progress";
import { ONBOARDING_SLIDES } from "./slides";

export const CREATE_WALLET_HREF = "/sign-up";
export const IMPORT_WALLET_HREF = "/sign-in";

/** Copy inset per Figma: 42 on screens 101/102, 33 on 135. Buttons are always 33. */
const COPY_GUTTER = { 33: "px-[33px]", 42: "px-[42px]" } as const;
export type CopyGutter = keyof typeof COPY_GUTTER;

/** How far a screen drifts and swells as it hands over. Both rest at zero. */
const DRIFT_PX = 18;
const SWELL = 0.05;

type SlideFrameProps = {
  /** Position in the carousel, so the screen can dissolve as it hands over. */
  index: number;
  /** Full-bleed background, stretches to the viewport. */
  backdrop?: ReactNode;
  /** Art positioned against the 393x852 stage, so it tracks the copy. */
  stageArt?: ReactNode;
  children: ReactNode;
  gutter?: CopyGutter;
  className?: string;
};

export function SlideFrame({
  index,
  backdrop,
  stageArt,
  children,
  gutter = 33,
  className,
}: SlideFrameProps) {
  const { position, animated } = useContext(CarouselProgressContext);
  const offset = slideOffset(position, index, ONBOARDING_SLIDES.length);
  const away = Math.min(1, Math.abs(offset));
  const eased = away * away * (3 - 2 * away);
  const current = away < 0.5;

  return (
    <article
      aria-hidden={!current || undefined}
      inert={!current}
      style={{
        opacity: 1 - eased,
        transform: `translateX(${-Math.sign(offset) * eased * DRIFT_PX}px) scale(${1 + SWELL * eased})`,
      }}
      className={cn(
        "absolute inset-0 isolate flex items-center justify-center overflow-hidden",
        animated
          ? "transition-[opacity,transform] duration-700 ease-jumpa"
          : "transition-none",
        className,
      )}
    >
      {backdrop}

      <div
        className={cn(
          "relative flex shrink-0 origin-top flex-col self-start",
          "[--board:calc(852px-62px*var(--squeeze,0))] h-[var(--board)]",
          "[--chrome-top:calc(54px+11px*var(--squeeze,0))]",
          "[--slack:calc(var(--vh,100dvh)-var(--board)*var(--fit,1))]",
          "[--lift:calc(max(0px,var(--slack))/2+max(calc(-1*var(--chrome-top)*var(--fit,1)),min(0px,var(--slack))))]",
          "[scale:var(--fit,1)] [translate:0_var(--lift)] [width:calc(100%/var(--fit,1))]",
        )}
      >
        {stageArt}

        <div className="relative mx-auto flex w-full max-w-[393px] flex-1 flex-col">
          <div
            className={cn(
              "flex flex-1 flex-col pt-[env(safe-area-inset-top)]",
              COPY_GUTTER[gutter],
            )}
          >
            {children}
          </div>

          {/* Reserves exact height for the single pinned footer in OnboardingCarousel */}
          <div aria-hidden="true" className="h-[176px] shrink-0" />
        </div>
      </div>
    </article>
  );
}

export function SlideHeading({
  children,
  supporting,
  className,
}: {
  children: ReactNode;
  supporting: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex w-[309px] max-w-full flex-col gap-3 text-jumpa-white",
        className,
      )}
    >
      <h2 className="font-semibold leading-[1.12] tracking-[-0.02em]">
        {children}
      </h2>
      <p className="text-sm leading-[19px] font-medium text-white/88">
        {supporting}
      </p>
    </div>
  );
}
