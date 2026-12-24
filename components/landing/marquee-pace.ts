const MARQUEES = ".animate-marquee-x, .animate-marquee-y";

/** How much faster a marquee runs at its quickest. */
const TOP_RATE = 7;
/** Scroll speed, in px/ms, that adds one to the rate. */
const PER_RATE = 0.7;
/** Share of the extra speed kept from one frame to the next. */
const FRICTION = 0.94;

/** Marquees pick up speed from the scroll, then coast back to their own pace. */
export function hurryMarquees(doc: Document): () => void {
  const view = doc.defaultView;
  if (!view) return () => {};

  const seen = new Set<Element>();
  let extra = 0;
  let frame = 0;
  let last = { y: view.scrollY, at: 0 };

  const setPace = (el: Element, rate: number) => {
    for (const animation of el.getAnimations()) animation.playbackRate = rate;
  };

  const coast = () => {
    extra *= FRICTION;
    if (extra < 0.02) extra = 0;
    for (const el of seen) setPace(el, 1 + extra);
    frame = extra ? view.requestAnimationFrame(coast) : 0;
  };

  const onScroll = (event: Event) => {
    const now = { y: view.scrollY, at: event.timeStamp };
    const speed = Math.abs(now.y - last.y) / Math.max(now.at - last.at, 8);
    last = now;
    if (!seen.size) return;
    extra = Math.max(extra, Math.min(speed / PER_RATE, TOP_RATE - 1));
    if (!frame) frame = view.requestAnimationFrame(coast);
  };

  const onScreen = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) {
        seen.add(target);
      } else if (seen.delete(target)) {
        setPace(target, 1);
      }
    }
  });
  for (const el of doc.querySelectorAll(MARQUEES)) onScreen.observe(el);
  view.addEventListener("scroll", onScroll, { passive: true });

  return () => {
    onScreen.disconnect();
    view.removeEventListener("scroll", onScroll);
    view.cancelAnimationFrame(frame);
  };
}
