"use client";

import { type CSSProperties, useEffect, useState } from "react";
import { SnowIcon } from "@/components/ui/icons/snow";
import { festivePhase } from "@/lib/festive-season";
import { loopAnimation } from "@/lib/loop-animation";

/** Sparse reads as calm, and each flake is one more animation for the browser to run. */
const FLAKE_COUNT = 18;

/** Sideways position through one fall, as a share of the flake's sway: one full S-curve. */
const SWAY_PATH = [0, 0.71, 1, 0.71, 0, -0.71, -1, -0.71, 0];

/** One screen and a bit downwards while swaying `sway` px each side and turning half a turn. */
function fallKeyframes(sway: number): Keyframe[] {
  return SWAY_PATH.map((side, i) => {
    const t = i / (SWAY_PATH.length - 1);
    return {
      transform: `translate3d(${(side * sway).toFixed(1)}px, calc(${t * 100}dvh + ${t * 2}rem), 0) rotate(${t * 180}deg)`,
    };
  });
}

/** A fixed seed, so every render draws the same sky and nothing reshuffles. */
function makeFlakes(count: number) {
  let seed = 20261225;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  return Array.from({ length: count }, (_, i) => {
    const near = rand() > 0.7;
    // Nearer flakes are bigger and faster: depth without extra layers.
    const fall = (near ? 8 + rand() * 3 : 12 + rand() * 6) * 1000;
    return {
      // One lane per flake with jitter, so they never bunch on one side.
      left: ((i + rand()) / count) * 100,
      /** Dot diameter, in rem. */
      size: near ? 0.375 + rand() * 0.125 : 0.1875 + rand() * 0.125,
      opacity: near ? 0.95 : 0.6 + rand() * 0.3,
      crystal: i % 6 === 3,
      // A negative delay starts each flake part-way down, so it is snowing on the first frame.
      fallRef: loopAnimation(fallKeyframes(6 + rand() * 14), {
        duration: fall,
        delay: -rand() * fall,
      }),
    };
  });
}

const FLAKES = makeFlakes(FLAKE_COUNT);

/**
 * Light snow over the screen, under the tab bar and sheets and never in the way of a tap.
 * Only in the festive season, mounted once the page is idle, and not at all when the
 * user prefers reduced motion. Renders nothing until then, so server and client agree.
 */
export function Snowfall() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (
      !festivePhase(new Date()) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const start = () => setReady(true);
    // Safari has no requestIdleCallback yet.
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(start, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(start, 600);
    return () => window.clearTimeout(id);
  }, []);

  if (!ready) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-10 mx-auto max-w-app animate-fade overflow-hidden motion-reduce:hidden"
    >
      {FLAKES.map((flake) => (
        <span
          key={flake.left}
          ref={flake.fallRef}
          className="absolute -top-4"
          style={{ left: `${flake.left}%`, opacity: flake.opacity }}
        >
          {flake.crystal ? (
            <SnowIcon className="block size-3 text-jumpa-primary-300" />
          ) : (
            <span
              className="block size-(--flake) rounded-full bg-jumpa-white shadow-jumpa-snow"
              style={{ "--flake": `${flake.size}rem` } as CSSProperties}
            />
          )}
        </span>
      ))}
    </div>
  );
}
