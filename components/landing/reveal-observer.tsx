"use client";

import "@/components/landing/landing-motion.css";
import { useCallback } from "react";
import { queueImages } from "@/components/landing/image-queue";
import { hurryMarquees } from "@/components/landing/marquee-pace";
import { leanToPointer } from "@/components/landing/pointer-depth";

/**
 * Plays a marketing page's motion as it scrolls into view. One island for the
 * whole page; the sections only carry markers, and the animations themselves
 * are in `app/globals.css` and `landing-motion.css`, which loads with it.
 *
 *   `.reveal*`  enters once, when its own edge comes up.
 *   `.scene`    a picture made of parts: every `.reveal*` inside waits until
 *               the whole scene is in view, then they enter in order. While it
 *               stays on screen it also carries `data-live`, which is what lets
 *               its idle loops run, so nothing loops where nobody can see it.
 *
 * Three rules make this safe to add to a server-rendered marketing page:
 *
 * Nothing is hidden in CSS. This island is the only thing that hides anything,
 * so with JS off — and for a crawler — the page renders exactly as it does at
 * rest, with no reveal ever starting.
 *
 * It hides only what is below the fold. Anything already on screen has been
 * painted at rest since the server's HTML arrived, and replaying it after
 * hydration would read as a flicker; the hero plays its entrance from plain
 * `animate-*` utilities instead, which run from the first paint with no JS at
 * all. The work hangs off a ref callback, which fires before paint, so an
 * element still below the fold is hidden before it can ever be seen.
 *
 * Nothing it hides can stay hidden. A breakpoint's `display: none` is skipped,
 * and so is anything clipped sideways unless it is a carousel's scene, which
 * comes into view on a swipe. The holds are released at the foot of the page.
 */

const TARGETS = [
  ".reveal",
  ".reveal-left",
  ".reveal-right",
  ".reveal-zoom",
  ".reveal-bar",
  ".reveal-pop",
  ".reveal-drop",
  ".reveal-deal",
  ".reveal-sweep",
  ".reveal-unlock",
  ".reveal-hop",
  ".reveal-wipe",
  ".reveal-open",
  ".reveal-words",
].join(",");

/** Hold a reveal until the element's top edge is a little way onto the screen. */
const ROOT_MARGIN = "0px 0px -12% 0px";

/** A scene plays once this much of it shows, or it fills this much of the screen. */
const SCENE_SHARE = 0.45;

function watch(node: HTMLElement): () => void {
  const doc = node.ownerDocument;
  const view = doc.defaultView;
  if (!view) return () => {};

  const fold = view.innerHeight;
  const waiting = new Set<HTMLElement>();
  /** Each scene that still has to play, and the parts it is holding. */
  const scenes = new Map<HTMLElement, HTMLElement[]>();

  function hide(el: HTMLElement) {
    el.dataset.revealWait = "";
    waiting.add(el);
  }

  function show(el: HTMLElement) {
    waiting.delete(el);
    delete el.dataset.revealWait;
    el.dataset.revealIn = "";
    edges.unobserve(el);
  }

  function play(scene: HTMLElement) {
    for (const part of scenes.get(scene) ?? []) show(part);
    scenes.delete(scene);
  }

  const edges = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) show(entry.target as HTMLElement);
      }
    },
    { rootMargin: ROOT_MARGIN },
  );

  const stage = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const scene = entry.target as HTMLElement;
        const filled = entry.intersectionRect.height / view.innerHeight;
        if (Math.max(entry.intersectionRatio, filled) >= SCENE_SHARE) {
          play(scene);
        }
        // Loops wait for the entrance, and stop once the scene has left.
        scene.toggleAttribute(
          "data-live",
          entry.isIntersecting && !scenes.has(scene),
        );
      }
    },
    { threshold: [0, 0.15, 0.3, SCENE_SHARE, 0.6] },
  );

  for (const scene of doc.querySelectorAll<HTMLElement>(".scene")) {
    // Observed even when it cannot wait, so its loops still know when to run.
    stage.observe(scene);
    if (!scene.getClientRects().length) continue;
    if (scene.getBoundingClientRect().top < fold) continue;
    const parts = [...scene.querySelectorAll<HTMLElement>(TARGETS)];
    scenes.set(scene, parts);
    for (const part of parts) hide(part);
  }

  for (const el of doc.querySelectorAll<HTMLElement>(TARGETS)) {
    if (el.parentElement?.closest(".scene")) continue;
    if (!el.getClientRects().length) continue;
    const box = el.getBoundingClientRect();
    if (box.top < fold) continue;
    if (box.right <= 0 || box.left >= view.innerWidth) continue;
    hide(el);
    edges.observe(el);
  }

  /**
   * The holds shrink the viewport's bottom edge, and the last elements on the
   * page can never clear it — there is no scroll left to carry them up. At the
   * foot of the document nothing is below the fold any more, so the rest goes.
   */
  const flush = () => {
    const end = doc.documentElement.scrollHeight - view.innerHeight;
    if (view.scrollY < end - 2) return;
    for (const scene of [...scenes.keys()]) play(scene);
    for (const el of [...waiting]) show(el);
    view.removeEventListener("scroll", flush);
  };
  view.addEventListener("scroll", flush, { passive: true });

  const stops = [
    markCurrentSection(doc),
    leanToPointer(doc),
    hurryMarquees(doc),
    queueImages(doc),
  ];

  return () => {
    edges.disconnect();
    stage.disconnect();
    for (const stop of stops) stop();
    view.removeEventListener("scroll", flush);
  };
}

/** Lights the nav link of the section crossing the middle of the screen. */
function markCurrentSection(doc: Document): () => void {
  const links = new Map<Element, Element>();
  const middle = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const link = links.get(entry.target);
        if (entry.isIntersecting)
          link?.setAttribute("aria-current", "location");
        else link?.removeAttribute("aria-current");
      }
    },
    { rootMargin: "-50% 0px -50% 0px" },
  );
  for (const link of doc.querySelectorAll("[data-section-link]")) {
    const id = link.getAttribute("href")?.split("#")[1];
    const section = id && doc.getElementById(id);
    if (!section) continue;
    links.set(section, link);
    middle.observe(section);
  }
  return () => middle.disconnect();
}

export function RevealObserver() {
  const attach = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    return watch(node);
  }, []);

  return <span ref={attach} hidden />;
}
