/** How many pictures are fetched at a time. The host drops bursts of 60 files and is steady at 20. */
const AT_ONCE = 10;

/**
 * Fetches the page's lazy pictures before the scroll reaches them, nearest to
 * the screen first and a few at a time. Left to itself, a lazy picture that
 * slides in sideways or is unclipped by a step is only requested once it shows,
 * so it arrives blank. A breakpoint's `display: none` is skipped, so a visitor
 * never pays for the other layout's art.
 */
export function queueImages(doc: Document): () => void {
  const view = doc.defaultView;
  if (!view) return () => {};

  const waiting = new Set(
    doc.querySelectorAll<HTMLImageElement>('main img[loading="lazy"]'),
  );
  let fetching = 0;
  let stopped = false;

  const isLaidOut = (img: Element) => img.getClientRects().length > 0;

  const nearest = () => {
    let pick: HTMLImageElement | null = null;
    let least = Number.POSITIVE_INFINITY;
    for (const img of waiting) {
      if (!isLaidOut(img)) continue;
      const box = img.getBoundingClientRect();
      const away = Math.max(box.top - view.innerHeight, -box.bottom, 0);
      if (away < least) {
        least = away;
        pick = img;
      }
    }
    return pick;
  };

  const fill = () => {
    while (!stopped && fetching < AT_ONCE) {
      const img = nearest();
      if (!img) return;
      // Marquee copies and rating stars share one download, so one place too.
      for (const copy of waiting) {
        if (copy.src !== img.src || !isLaidOut(copy)) continue;
        waiting.delete(copy);
        copy.loading = "eager";
      }
      fetching += 1;
      // Settles once the picture is ready to paint, or has failed.
      img
        .decode()
        .catch(() => {})
        .finally(() => {
          fetching -= 1;
          fill();
        });
    }
  };

  // The first screen goes first.
  if (doc.readyState === "complete") fill();
  else view.addEventListener("load", fill, { once: true });

  return () => {
    stopped = true;
    view.removeEventListener("load", fill);
  };
}
