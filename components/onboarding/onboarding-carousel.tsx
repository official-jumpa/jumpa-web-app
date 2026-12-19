"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { observeFit } from "./board-fit";
import { CarouselProgressContext } from "./carousel-progress";
import { PaginationDots } from "./pagination-dots";
import { CREATE_WALLET_HREF, IMPORT_WALLET_HREF } from "./slide-frame";
import { ONBOARDING_SLIDES } from "./slides";
import { ChatSlide } from "./slides/chat-slide";
import { CoinsSlide } from "./slides/coins-slide";
import { HeroSlide } from "./slides/hero-slide";

const AUTO_ADVANCE_MS = 4200;
const RESUME_AFTER_INPUT_MS = 8000;
const SETTLE_MS = 140;
const COMMIT = 0.08;

const COUNT = ONBOARDING_SLIDES.length;
const TRACK = ["back", "home", "forward"];
const HOME = 1;

export function OnboardingCarousel() {
  const scroller = useRef<HTMLDivElement>(null);
  const heldUntil = useRef(0);
  const [index, setIndex] = useState(0);
  const [shift, setShift] = useState<number | null>(null);

  const attach = useCallback((el: HTMLDivElement | null) => {
    scroller.current = el;
    if (!el) return;

    const park = () => {
      el.scrollLeft = el.clientWidth * HOME;
    };
    park();
    let left = 2;
    let raf = requestAnimationFrame(function reset() {
      park();
      left -= 1;
      if (left > 0) raf = requestAnimationFrame(reset);
    });

    const stopObserving = observeFit(el);
    return () => {
      cancelAnimationFrame(raf);
      stopObserving();
    };
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;

    let settle = 0;
    let from: number | null = null;
    let peak = 0;
    let down = false;

    const arm = () => {
      window.clearTimeout(settle);
      settle = window.setTimeout(end, SETTLE_MS);
    };

    const commit = () => {
      const width = el.clientWidth;
      if (!width) return;
      const travelled = from === null ? 0 : el.scrollLeft / width - from;
      let step = Math.round(travelled);
      if (!step && Math.abs(peak) >= COMMIT) step = Math.sign(peak);
      if (step) setIndex((i) => (((i + step) % COUNT) + COUNT) % COUNT);
      from = null;
      peak = 0;
      window.clearTimeout(settle);
      el.scrollLeft = width * HOME;
      setShift(null);
    };

    const end = () => {
      const width = el.clientWidth;
      if (!width) return;
      const at = el.scrollLeft / width;
      if (from !== null && (down || Math.abs(at - Math.round(at)) > 0.01)) {
        arm();
        return;
      }
      commit();
    };

    const hold = () => {
      heldUntil.current = Date.now() + RESUME_AFTER_INPUT_MS;
      const width = el.clientWidth;
      if (from === null && width) {
        from = Math.round(el.scrollLeft / width);
        peak = 0;
      }
      arm();
    };

    const press = () => {
      down = true;
      hold();
    };

    const lift = () => {
      down = false;
      heldUntil.current = Date.now() + RESUME_AFTER_INPUT_MS;
      if (from !== null) commit();
    };

    const onScroll = () => {
      const width = el.clientWidth;
      if (from !== null && width) {
        const nextShift = el.scrollLeft / width - from;
        if (Math.abs(nextShift) > Math.abs(peak)) peak = nextShift;
        setShift(nextShift);
      }
      arm();
    };

    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("pointerdown", hold);
    el.addEventListener("pointerup", lift);
    el.addEventListener("touchstart", press, { passive: true });
    el.addEventListener("touchend", lift, { passive: true });
    el.addEventListener("touchcancel", lift, { passive: true });
    el.addEventListener("wheel", hold, { passive: true });

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const timer = reduced
      ? 0
      : window.setInterval(() => {
          if (from !== null || Date.now() < heldUntil.current) return;
          setIndex((i) => (i + 1) % COUNT);
        }, AUTO_ADVANCE_MS);

    return () => {
      window.clearInterval(timer);
      window.clearTimeout(settle);
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("pointerdown", hold);
      el.removeEventListener("pointerup", lift);
      el.removeEventListener("touchstart", press);
      el.removeEventListener("touchend", lift);
      el.removeEventListener("touchcancel", lift);
      el.removeEventListener("wheel", hold);
    };
  }, []);

  const handleSelectSlide = useCallback((nextIndex: number) => {
    heldUntil.current = Date.now() + RESUME_AFTER_INPUT_MS;
    setShift(null);
    setIndex(nextIndex);
  }, []);

  const progress = useMemo(
    () => ({ position: index + (shift ?? 0), animated: shift === null }),
    [index, shift],
  );

  const onHero = index === 2;

  return (
    <div
      ref={attach}
      className="mx-auto flex h-dvh max-w-app snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <div className="sticky left-0 z-10 -mr-[100%] h-dvh w-full shrink-0 overflow-hidden bg-jumpa-primary-600">
        <CarouselProgressContext.Provider value={progress}>
          <ChatSlide index={0} />
          <CoinsSlide index={1} />
          <HeroSlide index={2} />

          {/* Single pinned footer layer — zero ghosting of dots or CTAs across transitions */}
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-hidden">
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
              <div className="relative mx-auto flex w-full max-w-[393px] flex-1 flex-col justify-end">
                <div className="pointer-events-auto mt-[calc(-14px*var(--squeeze,0))] px-[33px] pb-[calc(31px+env(safe-area-inset-bottom))]">
                  <PaginationDots
                    onSelect={handleSelectSlide}
                    className="mb-[calc(15px-10px*var(--squeeze,0))]"
                  />
                  <div className="flex flex-col gap-2.5">
                    <Link
                      prefetch
                      href={CREATE_WALLET_HREF}
                      className={cn(
                        "tap flex h-[52px] w-full items-center justify-center rounded-pill px-4 text-base leading-4 font-semibold transition-colors duration-300 active:scale-[0.98]",
                        onHero
                          ? "bg-jumpa-primary-600 text-jumpa-white"
                          : "bg-jumpa-white text-jumpa-primary-600",
                      )}
                    >
                      Create account
                    </Link>
                    <Link
                      prefetch
                      href={IMPORT_WALLET_HREF}
                      className={cn(
                        "tap flex h-[52px] w-full items-center justify-center rounded-pill border px-4 text-base leading-4 font-medium text-jumpa-white backdrop-blur-sm transition-colors duration-300 active:scale-[0.98]",
                        onHero
                          ? "border-white/30 bg-black/25"
                          : "border-white/27 bg-white/17",
                      )}
                    >
                      I already have an account
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </CarouselProgressContext.Provider>
      </div>

      {TRACK.map((slot) => (
        <div
          key={slot}
          aria-hidden
          className="h-dvh w-full shrink-0 snap-center"
        />
      ))}
    </div>
  );
}
