/**
 * The path of the logo's ball, built one move at a time and played as a single
 * transform animation, so the browser runs it off the main thread.
 *
 * Points are offsets from where the ball rests, in px, and mean the spot it
 * touches down on: the ball needs `transform-origin: bottom`.
 */

export interface Point {
  x: number;
  y: number;
}

interface Frame extends Point {
  at: number;
  /** Squash and stretch. */
  sx: number;
  sy: number;
}

export const HOME: Point = { x: 0, y: 0 };

/** Positions are this far apart; the browser fills in the frames between. */
const SAMPLE_MS = 28;
const SQUASH_MS = 80;

export class BallTrack {
  private readonly frames: Frame[];
  private here: Point;
  private now = 0;

  /** `gravity` in px/ms², shared by every hop so they all feel like one ball. */
  constructor(
    start: Point,
    private readonly gravity: number,
  ) {
    this.here = start;
    this.frames = [{ ...start, at: 0, sx: 1, sy: 1 }];
  }

  /** The gravity that makes a level hop of `lift` px last `ms`. */
  static gravityFor(lift: number, ms: number): number {
    return (8 * lift) / ms ** 2;
  }

  private push(at: number, point: Point, sx = 1, sy = 1) {
    this.frames.push({ ...point, at, sx, sy });
  }

  /** Flattens against the ground and springs back. `deep` runs 0 to 1. */
  squash(ms = SQUASH_MS, deep = 0.3): this {
    this.push(this.now + ms * 0.4, this.here, 1 + deep, 1 - deep);
    this.now += ms;
    this.push(this.now, this.here);
    return this;
  }

  /** Shrinks to `scale` where it stands, waits, and springs back to full size. */
  settle(scale: number, ms: number): this {
    this.push(this.now + 60, this.here, scale, scale);
    this.push(this.now + ms - 120, this.here, scale, scale);
    this.now += ms;
    this.push(this.now, this.here);
    return this;
  }

  /** Rolls through `points`, which are taken as evenly spaced. */
  roll(points: Point[], ms: number, ease: (t: number) => number): this {
    const path = [this.here, ...points];
    const steps = Math.ceil(ms / SAMPLE_MS);
    for (let i = 1; i <= steps; i++) {
      const along = ease(i / steps) * points.length;
      const leg = Math.min(Math.floor(along), points.length - 1);
      const [a, b] = [path[leg], path[leg + 1]];
      this.push(this.now + (ms * i) / steps, {
        x: a.x + (b.x - a.x) * (along - leg),
        y: a.y + (b.y - a.y) * (along - leg),
      });
    }
    this.now += ms;
    this.here = path[path.length - 1];
    return this;
  }

  /**
   * One arc, its top `lift` px above the higher end. `hang` slows it without
   * changing its shape; `swing` px bows it sideways as it falls, around what is
   * in the way. Returns the moment it lands.
   */
  hop(to: Point, lift: number, { hang = 1, swing = 0 } = {}): number {
    const from = this.here;
    const g = this.gravity / hang ** 2;
    const top = Math.min(from.y, to.y) - lift;
    const up = Math.sqrt((2 * (from.y - top)) / g);
    const down = Math.sqrt((2 * (to.y - top)) / g);
    const ms = up + down;
    const steps = Math.ceil(ms / SAMPLE_MS);
    for (let i = 1; i <= steps; i++) {
      const along = i / steps;
      const t = ms * along;
      const stretch = 0.12 * (Math.abs(t - up) / Math.max(up, down));
      this.push(
        this.now + t,
        {
          x:
            from.x +
            (to.x - from.x) * along +
            swing * Math.sin(Math.PI * along ** 2.5),
          y: top + (g * (t - up) ** 2) / 2,
        },
        1 - stretch,
        1 + stretch,
      );
    }
    this.now += ms;
    this.here = to;
    return this.now;
  }

  play(ball: HTMLElement, options?: KeyframeAnimationOptions): Animation {
    const px = (value: number) => `${value.toFixed(2)}px`;
    return ball.animate(
      this.frames.map(({ at, x, y, sx, sy }) => ({
        offset: Math.min(at / this.now, 1),
        transform: `translate(${px(x)}, ${px(y)}) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`,
      })),
      { duration: this.now, ...options },
    );
  }
}

/** What the ball lands on gives a little, `at` ms from now. */
export function dip(el: HTMLElement, at: number, depth = "0.055em"): Animation {
  return el.animate(
    { translate: ["0 0", `0 ${depth}`, `0 calc(${depth} / -3)`, "0 0"] },
    { duration: 440, delay: at, easing: "ease-out" },
  );
}
