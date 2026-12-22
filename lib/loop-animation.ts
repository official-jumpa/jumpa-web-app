/** Every loop on the page, so a scroll can hold them all still at once. */
const looping = new Set<Animation>();
let resumeTimer: number | undefined;
const RESUME_AFTER_MS = 200;

/**
 * Any running animation, even a compositor one, costs a restyle on each frame the page draws,
 * and a scroll draws every frame. Holding the loops still meanwhile keeps scrolling as cheap
 * as it is without them; they carry on once the page settles.
 */
function holdWhileScrolling() {
  if (resumeTimer === undefined) {
    for (const animation of looping) animation.pause();
  } else {
    window.clearTimeout(resumeTimer);
  }
  resumeTimer = window.setTimeout(() => {
    resumeTimer = undefined;
    for (const animation of looping) animation.play();
  }, RESUME_AFTER_MS);
}

const SCROLL_LISTENER = { capture: true, passive: true } as const;

/**
 * A ref callback that loops a decorative animation on its element and cancels it on unmount.
 * Web Animations rather than CSS: a CSS animation fires DOM events React listens for at the
 * root, so every loop wakes the page; these run on the compositor alone. Skipped when the
 * user prefers reduced motion. Create it once at module scope, so React keeps the same ref.
 */
export function loopAnimation(
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions,
) {
  return (element: Element | null) => {
    if (
      !element ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const animation = element.animate(keyframes, {
      iterations: Number.POSITIVE_INFINITY,
      ...options,
    });
    if (looping.size === 0) {
      window.addEventListener("scroll", holdWhileScrolling, SCROLL_LISTENER);
    }
    looping.add(animation);
    if (resumeTimer !== undefined) animation.pause();

    return () => {
      animation.cancel();
      looping.delete(animation);
      if (looping.size > 0) return;
      window.removeEventListener("scroll", holdWhileScrolling, SCROLL_LISTENER);
      window.clearTimeout(resumeTimer);
      resumeTimer = undefined;
    };
  };
}
