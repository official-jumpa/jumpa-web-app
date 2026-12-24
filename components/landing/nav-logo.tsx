"use client";

import Link from "next/link";
import { type PointerEvent, useEffect, useRef } from "react";
import { type LogoBall, logoBall } from "@/components/landing/logo-ball";
import { JumpaLogoBase } from "@/components/ui/icons/jumpa-logo-base";
import { cn } from "@/lib/cn";

/**
 * The header logo, with its ball free to leave. It reads the headline out once
 * it has landed, hops as each section comes up, and jumps when pointed at.
 * With no JS or reduced motion it is simply the logo.
 */
export function NavLogo({ className }: { className: string }) {
  const ball = useRef<HTMLSpanElement>(null);
  const swoosh = useRef<SVGPathElement>(null);
  const moves = useRef<LogoBall>(null);

  useEffect(() => {
    const el = ball.current;
    if (!el) return;
    const logo = logoBall(el, swoosh.current);
    moves.current = logo;

    // The headline is still arriving at the first paint; let it finish.
    let gone = false;
    const heading = document.querySelector("h1");
    const arriving = heading?.getAnimations({ subtree: true }) ?? [];
    Promise.allSettled(arriving.map((a) => a.finished)).then(() => {
      if (!gone) logo.tour();
    });

    const middle = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) logo.nudge();
      },
      { rootMargin: "-50% 0px -50% 0px" },
    );
    for (const section of document.querySelectorAll("main section[id]")) {
      middle.observe(section);
    }

    return () => {
      gone = true;
      middle.disconnect();
      logo.stop();
    };
  }, []);

  const onPointerEnter = (event: PointerEvent) => {
    if (event.pointerType === "mouse") moves.current?.jump();
  };

  return (
    <Link
      href="/"
      aria-label="Jumpa home"
      onPointerEnter={onPointerEnter}
      onClick={() => moves.current?.tour()}
      className={cn("text-jumpa-logo", className)}
    >
      <JumpaLogoBase swooshRef={swoosh} className="block w-full" />
      <span
        ref={ball}
        className="absolute top-[1.54%] left-[0.245%] aspect-square w-[15.68%] origin-bottom rounded-full bg-current"
      />
    </Link>
  );
}
