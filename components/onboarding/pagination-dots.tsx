"use client";

import { useContext } from "react";
import { cn } from "@/lib/cn";
import { CarouselProgressContext, slideDistance } from "./carousel-progress";
import { ONBOARDING_SLIDES } from "./slides";

const DOT_MIN = 17;
const DOT_MAX = 40;

export function PaginationDots({
  onSelect,
  className,
}: {
  onSelect?: (index: number) => void;
  className?: string;
}) {
  const { position, animated } = useContext(CarouselProgressContext);
  const ease = animated ? "duration-700 ease-jumpa" : "duration-0";

  return (
    <div
      role="tablist"
      aria-label="Onboarding slides"
      className={cn(
        "mx-auto flex h-4 w-fit items-center gap-0.5 rounded-pill border border-white/30 bg-white/20 p-1",
        className,
      )}
    >
      {ONBOARDING_SLIDES.map((slide, index) => {
        const weight = Math.max(
          0,
          1 - slideDistance(position, index, ONBOARDING_SLIDES.length),
        );
        const isActive = weight > 0.5;
        return (
          <button
            key={slide}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-label={`Slide ${index + 1} of ${ONBOARDING_SLIDES.length}`}
            onClick={(event) => {
              event.stopPropagation();
              onSelect?.(index);
            }}
            className={cn(
              "relative h-2 cursor-pointer overflow-hidden rounded-pill bg-white/65 transition-[width]",
              ease,
            )}
            style={{ width: DOT_MIN + (DOT_MAX - DOT_MIN) * weight }}
          >
            <span
              className={cn(
                "absolute inset-0 bg-jumpa-alt-400 transition-opacity",
                ease,
              )}
              style={{ opacity: weight }}
            />
          </button>
        );
      })}
    </div>
  );
}
