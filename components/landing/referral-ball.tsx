"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";
import { BallTrack, dip, type Point } from "@/components/landing/ball-track";
import { glyphBox } from "@/components/landing/glyph-box";
import { cn } from "@/lib/cn";
import { prefersReducedMotion } from "@/lib/prefers-reduced-motion";

/** One bounce between steps, in ball widths and ms. */
const BOUNCE = { lift: 3.4, ms: 420 };
const SPARKS = [
  "bg-jumpa-logo",
  "bg-jumpa-alt-400",
  "bg-jumpa-primary-400",
] as const;
const SPARK_COUNT = 12;

/** Sparks fly out on a ring, flattened and lifted so they clear the heading. */
function spark(i: number): CSSProperties {
  const angle = (i / SPARK_COUNT) * 2 * Math.PI;
  const reach = i % 2 ? 78 : 112;
  return {
    "--dx": `calc(${(Math.cos(angle) * reach).toFixed(1)} * var(--spacing))`,
    "--dy": `calc(${(Math.sin(angle) * reach * 0.7 - 14).toFixed(1)} * var(--spacing))`,
  } as CSSProperties;
}

/**
 * The logo's ball as the friend you invite: over the three steps in order, then
 * up onto the reward at the end of the heading. Plays once, when the steps are
 * all on screen. Its parent has to be the positioned box holding both.
 */
export function ReferralBall() {
  const ball = useRef<HTMLSpanElement>(null);
  /** Where the reward was hit, from the parent's corner. */
  const [hit, setHit] = useState<Point | null>(null);

  useEffect(() => {
    const el = ball.current;
    const area = el?.parentElement;
    if (!el || !area || prefersReducedMotion()) return;
    const steps = [...area.querySelectorAll<HTMLElement>("[data-ball-step]")];
    const reward = [...area.querySelectorAll<HTMLElement>("h2 .word")].at(-1);
    const trigger = steps.at(-1)?.closest("li");
    if (!trigger || !reward) return;
    const playing: Animation[] = [];

    const run = () => {
      const rest = el.getBoundingClientRect();
      const from = (x: number, y: number) => ({
        x: x - rest.left - rest.width / 2,
        y: y - rest.bottom,
      });
      const size = rest.width;
      const lift = size * BOUNCE.lift;
      const spots = steps.map((step) => {
        const box = step.getBoundingClientRect();
        return from(box.left + box.width / 2, box.top);
      });
      const glyph = glyphBox(
        reward,
        Math.floor((reward.textContent ?? "").length / 2),
      );
      if (!glyph) return;
      const prize = from(glyph.x, glyph.top);

      const track = new BallTrack(
        { x: spots[0].x, y: spots[0].y - lift * 2 },
        BallTrack.gravityFor(lift, BOUNCE.ms),
      );
      spots.forEach((spot, i) => {
        // Stacked on a phone, the next icon is under this one: go round it.
        const under = i > 0 && Math.abs(spot.x - spots[i - 1].x) < size;
        const swing = under ? -(steps[i].offsetWidth / 2 + size * 0.65) : 0;
        const land = track.hop(spot, i ? lift : 0, { swing });
        track.squash();
        playing.push(dip(steps[i], land, "14%"));
      });
      const won = track.hop(prize, size * 2, { hang: 1.25 });
      track.settle(0, 240);
      playing.push(dip(reward, won, "0.09em"));

      const move = track.play(el);
      const ms = Number(move.effect?.getTiming().duration);
      playing.push(
        move,
        el.animate(
          { opacity: [0, 1, 1, 0], offset: [0, 0.04, won / ms, 1] },
          { duration: ms },
        ),
      );
      const burst = setTimeout(
        () => setHit({ x: prize.x + size / 2, y: prize.y + size }),
        won,
      );
      move.addEventListener("cancel", () => clearTimeout(burst));
    };

    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        seen.disconnect();
        // The cards start arriving on this same frame; measure once they are in.
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const arriving = area.getAnimations({ subtree: true });
            Promise.allSettled(arriving.map((a) => a.finished)).then(run);
          }),
        );
      },
      { threshold: 0.6 },
    );
    seen.observe(trigger);
    return () => {
      seen.disconnect();
      for (const animation of playing) animation.cancel();
    };
  }, []);

  return (
    <>
      <span
        ref={ball}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 size-16 origin-bottom rounded-full bg-jumpa-logo opacity-0 md:size-20"
      />
      {hit && (
        <span
          aria-hidden="true"
          style={{ left: hit.x, top: hit.y }}
          className="pointer-events-none absolute"
        >
          {Array.from({ length: SPARK_COUNT }, (_, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed, identical sparks.
              key={i}
              style={spark(i)}
              className={cn(
                "absolute size-7 animate-confetti rounded-full md:size-9",
                SPARKS[i % SPARKS.length],
              )}
            />
          ))}
        </span>
      )}
    </>
  );
}
