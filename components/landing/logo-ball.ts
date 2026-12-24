import {
  BallTrack,
  dip,
  HOME,
  type Point,
} from "@/components/landing/ball-track";
import { glyphBox } from "@/components/landing/glyph-box";
import { prefersReducedMotion } from "@/lib/prefers-reduced-motion";

/** The way up the swoosh from the ball's seat to its tip, in ball widths. */
const RAMP: readonly Point[] = [
  { x: 0.36, y: -0.11 },
  { x: 0.85, y: -0.47 },
  { x: 1.14, y: -0.76 },
];

/** One bounce on the headline: how high, in ems, and for how long. */
const BOUNCE = { em: 0.5, ms: 280 };
/** How long the ball stays put as the headline's full stop. */
const STAMP_MS = 460;
/** Scrolled further than this, the headline is no longer where it was measured. */
const DRIFT_PX = 3;

const easeIn = (t: number) => t * t;
const easeInOut = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;

export interface LogoBall {
  /** Up the swoosh, along the headline a word at a time, and home again. */
  tour: () => void;
  /** Up the swoosh and off its tip. */
  jump: () => void;
  /** A small hop on the spot. */
  nudge: () => void;
  stop: () => void;
}

/** The moves of the ball in the header logo. It always ends where it began. */
export function logoBall(
  ball: HTMLElement,
  swoosh: SVGPathElement | null,
): LogoBall {
  let playing: Animation[] = [];

  const busy = () => playing.length > 0;
  const up = () => {
    const size = ball.offsetWidth;
    return RAMP.map(({ x, y }) => ({ x: x * size, y: y * size }));
  };
  const down = () => [...up().slice(0, -1).reverse(), HOME];

  /** The swoosh gives under the ball `at` ms into a move. */
  const flex = (at: number) =>
    swoosh?.animate(
      { transform: ["none", "rotate(4deg)", "rotate(-1.5deg)", "none"] },
      { duration: 460, delay: at, easing: "ease-out" },
    );

  /** Holds the ball to one move at a time; `along` is what moves with it. */
  function run(move: Animation, along: (Animation | undefined)[] = []) {
    playing = [move, ...along.filter((a) => a !== undefined)];
    move.addEventListener("finish", () => {
      playing = [];
    });
    return move;
  }

  function stop() {
    for (const animation of playing) animation.cancel();
    playing = [];
  }

  function nudge() {
    if (busy() || prefersReducedMotion()) return;
    const size = ball.offsetWidth;
    const track = new BallTrack(HOME, BallTrack.gravityFor(size * 0.6, 340));
    const land = track.squash(140, 0.18).hop(HOME, size * 0.6);
    track.squash().hop(HOME, size * 0.16);
    run(track.play(ball), [flex(land)]);
  }

  function jump() {
    if (busy() || prefersReducedMotion()) return;
    const size = ball.offsetWidth;
    const ramp = up();
    const tip = ramp[ramp.length - 1];
    const track = new BallTrack(HOME, BallTrack.gravityFor(size, 460));
    const land = track
      .squash(140, 0.2)
      .roll(ramp, 240, easeIn)
      .hop(tip, size * 0.9);
    track.squash().roll(down(), 420, easeInOut).squash(120, 0.12);
    run(track.play(ball), [flex(land)]);
  }

  function tour() {
    const words = [
      ...document.querySelectorAll<HTMLElement>("[data-ball-word]"),
    ];
    const last = words.at(-1);
    if (!last || window.scrollY > DRIFT_PX) return jump();
    if (busy() || prefersReducedMotion()) return;

    const rest = ball.getBoundingClientRect();
    const foot = { x: rest.left + rest.width / 2, y: rest.bottom };
    const from = (x: number, y: number) => ({ x: x - foot.x, y: y - foot.y });
    const text = (word: HTMLElement) => word.textContent ?? "";

    const period = glyphBox(last, text(last).length - 1);
    const em = Number.parseFloat(getComputedStyle(last).fontSize);
    if (!period || !em) return;

    const lift = em * BOUNCE.em;
    const ramp = up();
    const track = new BallTrack(HOME, BallTrack.gravityFor(lift, BOUNCE.ms));
    const along: (Animation | undefined)[] = [];

    track.squash(180, 0.24).roll(ramp, 260, easeIn);
    for (const [i, word] of words.entries()) {
      const glyph = glyphBox(word, Math.floor(text(word).length / 2));
      if (!glyph) continue;
      // Off the ramp it keeps low, or it would leave the top of the screen.
      const land = track.hop(
        from(glyph.x, glyph.top),
        i ? lift : rest.width * 0.4,
      );
      track.squash();
      along.push(dip(word, land));
    }

    // The heading's full stop is square: the ball becomes it, then lets go.
    const stamped = track.hop(from(period.x, period.bottom), lift * 0.7);
    track.settle(period.width / rest.width, STAMP_MS);
    along.push(
      ball.animate(
        {
          borderRadius: ["50%", "0%", "0%", "50%"],
          offset: [0, 0.16, 0.72, 1],
        },
        { duration: STAMP_MS, delay: stamped },
      ),
    );

    const landed = track.hop(ramp[ramp.length - 1], rest.width * 0.5, {
      hang: 2,
    });
    track.squash().roll(down(), 460, easeInOut).squash(120, 0.12);
    along.push(flex(landed));
    const move = run(track.play(ball), along);

    // The header sticks and the headline does not, so a scroll calls it home.
    const recall = () => {
      if (window.scrollY <= DRIFT_PX || playing[0] !== move) return;
      const { transform } = getComputedStyle(ball);
      stop();
      run(
        ball.animate(
          { transform: [transform, "none"] },
          { duration: 480, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
        ),
      );
    };
    const settle = () => window.removeEventListener("scroll", recall);
    window.addEventListener("scroll", recall, { passive: true });
    move.addEventListener("finish", settle);
    move.addEventListener("cancel", settle);
  }

  return { tour, jump, nudge, stop };
}
