"use client";

import {
  Children,
  type FocusEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/cn";

const ADVANCE_MS = 5000;

const TRACK =
  "relative flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

/**
 * A native scroll-snap row with live dots that walks itself while on screen.
 * Slides are passed in as children so they stay server-rendered. Each sits in a
 * still slot that does the snapping, since a card that turns would snap askew.
 */
export function SnapCarousel({
  label,
  count,
  className,
  trackClassName,
  children,
}: {
  label: string;
  count: number;
  className?: string;
  /** Gutter, gap and scroll padding for the row. */
  trackClassName?: string;
  children: ReactNode;
}) {
  const root = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [held, setHeld] = useState(false);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.4 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const slides = Array.from(el.children) as HTMLElement[];
      // The last slide may not reach its snap point, so the end of the row wins.
      if (el.scrollLeft >= el.scrollWidth - el.clientWidth - 1) {
        setActive(slides.length - 1);
        return;
      }
      const origin = el.scrollLeft + slides[0].offsetLeft;
      let closest = 0;
      slides.forEach((slide, i) => {
        if (
          Math.abs(slide.offsetLeft - origin) <
          Math.abs(slides[closest].offsetLeft - origin)
        ) {
          closest = i;
        }
      });
      setActive(closest);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  // Keyed on `active` so a swipe or a tap on a dot restarts the full hold.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `active` is the trigger.
  useEffect(() => {
    if (held || !inView || count < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setTimeout(() => show((active + 1) % count), ADVANCE_MS);
    return () => clearTimeout(timer);
  }, [active, held, inView, count]);

  // Keyboard focus holds the row; a tapped dot gets no focus ring, so it does not.
  const onFocus = (event: FocusEvent) => {
    if (event.target.matches(":focus-visible")) setHeld(true);
  };

  const show = (index: number) => {
    const el = track.current;
    const slides = el ? (Array.from(el.children) as HTMLElement[]) : [];
    if (!el || !slides[index]) return;
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    el.scrollTo({
      left: slides[index].offsetLeft - slides[0].offsetLeft,
      behavior: reduce ? "auto" : "smooth",
    });
  };

  return (
    <section
      ref={root}
      aria-roledescription="carousel"
      aria-label={label}
      onTouchStart={() => setHeld(true)}
      onTouchEnd={() => setHeld(false)}
      onTouchCancel={() => setHeld(false)}
      onPointerEnter={(event) => event.pointerType === "mouse" && setHeld(true)}
      onPointerLeave={(event) =>
        event.pointerType === "mouse" && setHeld(false)
      }
      onFocus={onFocus}
      onBlur={() => setHeld(false)}
      className={cn("flex flex-col", className)}
    >
      <div ref={track} className={cn(TRACK, trackClassName)}>
        {Children.map(children, (slide) => (
          <div className="shrink-0 snap-start">
            <div className="swipe-turn">{slide}</div>
          </div>
        ))}
      </div>
      <div className="mx-auto mt-20 flex h-16 items-center gap-7 rounded-full border-u-1 border-jumpa-primary-100 bg-jumpa-primary-50 px-3">
        {Array.from({ length: count }, (_, i) => (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: one dot per slide, in order.
            key={i}
            type="button"
            aria-label={`Show ${i + 1} of ${count}`}
            aria-current={i === active}
            onClick={() => show(i)}
            className={cn(
              "relative h-8 w-17 rounded-full transition-colors duration-300 before:absolute before:-inset-x-3.5 before:-inset-y-8",
              i === active ? "bg-jumpa-primary-600" : "bg-jumpa-primary-100",
            )}
          />
        ))}
      </div>
    </section>
  );
}
