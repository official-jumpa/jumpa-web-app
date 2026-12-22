"use client";

import Image from "next/image";
import { loopAnimation } from "@/lib/loop-animation";

const SWING: Keyframe[] = [
  { transform: "rotate(-9deg)" },
  { transform: "rotate(9deg)" },
];

/** Each bauble on its own clock, so they swing out of step. */
const swingLime = loopAnimation(SWING, {
  duration: 2600,
  direction: "alternate",
  easing: "ease-in-out",
});
const swingWhite = loopAnimation(SWING, {
  duration: 3100,
  delay: -1300,
  direction: "alternate",
  easing: "ease-in-out",
});

/**
 * Snow settled along the balance card's top edge, with two baubles swinging from it
 * between the Balance Details chip and the refresh button.
 */
export function CardBaubles() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-12"
    >
      <span ref={swingLime} className="absolute top-1 right-25 origin-top">
        <Image
          src="/images/festive/bauble-lime.svg"
          alt=""
          width={24}
          height={40}
        />
      </span>
      <span ref={swingWhite} className="absolute top-1 right-17.5 origin-top">
        <Image
          src="/images/festive/bauble-white.svg"
          alt=""
          width={20}
          height={30}
        />
      </span>
      {/* Drawn after the baubles, so their strings hang out of the snow. */}
      <Image
        src="/images/festive/snow-ridge.svg"
        alt=""
        width={360}
        height={16}
        className="absolute inset-x-0 top-0 h-4 w-full"
      />
    </div>
  );
}
