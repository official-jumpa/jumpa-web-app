"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type ComponentType,
  type PointerEvent,
  type SVGProps,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { MessageCircleDotsIcon } from "@/components/ui/icons/message-circle-dots";
import { SOON, SoonTag } from "@/components/ui/soon-tag";
import { cn } from "@/lib/cn";
import { triggerHaptic } from "@/lib/haptics";

/**
 * A tab draws its stroked glyph at rest and the filled cut on the page it is on.
 * `soon` mutes one and takes it out of the tab order — drop it to go live.
 * `width` is the design's tab box, which is what spaces the tabs out on a phone.
 */
export type NavTab = {
  label: string;
  width: string;
  href: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  ActiveIcon: ComponentType<SVGProps<SVGSVGElement>>;
  soon?: boolean;
};

/**
 * What the floating bar occupies: 20px off the bottom + its own 60px + the safe
 * inset, plus 20px so the last row clears it rather than sitting against it.
 */
const CLEARANCE = "h-[calc(env(safe-area-inset-bottom)+100px)]";

const TAB =
  "relative z-10 flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1 select-none";
const LABEL = "text-[9px] leading-3 font-medium whitespace-nowrap";

const CHAT =
  "pointer-events-auto mr-2.25 flex size-14 shrink-0 items-center justify-center rounded-full bg-(image:--gradient-jumpa-nav-chat) text-jumpa-alt-400 shadow-[0_8px_24px_rgba(143,18,255,0.28),inset_0_1px_1px_rgba(255,255,255,0.45)]";

const DRAG_THRESHOLD_PX = 6;

type LensRect = { x: number; width: number };

/**
 * Floating frosted-glass tab bar with a CSS liquid-glass lens that expands on
 * press/drag/travel, tracks the pointer continuously during drag-to-scrub,
 * and springs onto the active tab on release.
 */
export function TabBar({
  tabs,
  current,
  chatHref,
  onNavigate,
}: {
  tabs: NavTab[];
  /** The href of the screen on show; it picks the open tab. */
  current: string;
  /** Where the chat button goes; `null` shows it muted and tagged Soon. */
  chatHref: string | null;
  /** Routes tab taps through the host, for one that keeps its own navigation stack. */
  onNavigate?: (href: string) => void;
}) {
  const router = useRouter();
  const navRef = useRef<HTMLElement>(null);
  const tabRefs = useRef<(HTMLElement | null)[]>([]);
  const moveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pointerIdRef = useRef<number | null>(null);
  const startXRef = useRef(0);
  const didDragRef = useRef(false);
  const dragTargetRef = useRef<string | null>(null);
  const suppressNextClickRef = useRef(false);
  const suppressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [tapped, setTapped] = useState<string | null>(null);
  const [lens, setLens] = useState<LensRect | null>(null);
  const [dragX, setDragX] = useState<number | null>(null);
  const [hasMeasured, setHasMeasured] = useState(false);
  const [isPressed, setIsPressed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isTraveling, setIsTraveling] = useState(false);

  const open = tabs.findIndex(({ href }) => href === (tapped ?? current));

  // Clear optimistic `tapped` state when the route lands
  // biome-ignore lint/correctness/useExhaustiveDependencies: route landing resets optimistic tap
  useLayoutEffect(() => {
    setTapped(null);
  }, [current]);

  // Safety fallback: if navigation is cancelled/fails, don't leave the lens stuck
  useEffect(() => {
    if (!tapped || tapped === current) return;
    const timeout = setTimeout(() => setTapped(null), 2500);
    return () => clearTimeout(timeout);
  }, [tapped, current]);

  // Measure the active tab box and keep it synced on resize
  useLayoutEffect(() => {
    const tab = tabRefs.current[open];
    if (!tab?.parentElement) return;

    const place = () => {
      const center = tab.offsetLeft + tab.offsetWidth / 2;
      const lensWidth = Math.max(tab.offsetWidth, 54);
      setLens((prev) => {
        if (prev && Math.abs(prev.x - center) > 2 && !didDragRef.current) {
          setIsTraveling(true);
          if (moveTimerRef.current) clearTimeout(moveTimerRef.current);
          moveTimerRef.current = setTimeout(() => setIsTraveling(false), 320);
        }
        return { x: center, width: lensWidth };
      });
      if (!hasMeasured) {
        requestAnimationFrame(() => setHasMeasured(true));
      }
    };

    place();
    const observer = new ResizeObserver(place);
    observer.observe(tab.parentElement);
    return () => observer.disconnect();
  }, [open, hasMeasured]);

  useEffect(() => {
    return () => {
      if (moveTimerRef.current) clearTimeout(moveTimerRef.current);
      if (suppressTimerRef.current) clearTimeout(suppressTimerRef.current);
    };
  }, []);

  // Release `isPressed` if the pointer slips vertically outside `<nav>` without dragging
  useEffect(() => {
    if (!isPressed) return;
    const handleWindowRelease = () => {
      if (didDragRef.current) return;
      pointerIdRef.current = null;
      dragTargetRef.current = null;
      setIsPressed(false);
    };
    window.addEventListener("pointerup", handleWindowRelease);
    window.addEventListener("pointercancel", handleWindowRelease);
    return () => {
      window.removeEventListener("pointerup", handleWindowRelease);
      window.removeEventListener("pointercancel", handleWindowRelease);
    };
  }, [isPressed]);

  const findNearestLiveTab = (clientX: number): number | null => {
    let bestIdx: number | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    tabs.forEach((tab, idx) => {
      if (tab.soon) return;
      const el = tabRefs.current[idx];
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const center = rect.left + rect.width / 2;
      const dist = Math.abs(clientX - center);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });
    return bestIdx;
  };

  const clampLensX = (clientX: number): number | null => {
    const nav = navRef.current;
    if (!nav) return null;
    const navRect = nav.getBoundingClientRect();
    const halfLens = (lens?.width ?? 60) / 2;
    const pad = 6;
    const minX = halfLens + pad;
    const maxX = Math.max(minX, navRect.width - halfLens - pad);
    const localX = clientX - navRect.left;
    return Math.min(maxX, Math.max(minX, localX));
  };

  const handleNavPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    pointerIdRef.current = event.pointerId;
    startXRef.current = event.clientX;
    didDragRef.current = false;
    dragTargetRef.current = tapped ?? current;
    setIsPressed(true);
  };

  const handleNavPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (pointerIdRef.current !== event.pointerId) return;

    if (!didDragRef.current) {
      if (Math.abs(event.clientX - startXRef.current) < DRAG_THRESHOLD_PX) {
        return;
      }
      didDragRef.current = true;
      setIsDragging(true);
      try {
        navRef.current?.setPointerCapture(event.pointerId);
      } catch {
        // Ignore if capture is unavailable
      }
    }

    const nextX = clampLensX(event.clientX);
    if (nextX !== null) setDragX(nextX);

    const nearest = findNearestLiveTab(event.clientX);
    if (nearest === null) return;
    const targetTab = tabs[nearest];
    if (targetTab && !targetTab.soon && targetTab.href !== dragTargetRef.current) {
      dragTargetRef.current = targetTab.href;
      triggerHaptic("light");
      setTapped(targetTab.href);
    }
  };

  const finishDrag = (event: PointerEvent<HTMLElement>, cancelled: boolean) => {
    if (pointerIdRef.current !== event.pointerId) return;

    const wasDragging = didDragRef.current;
    const targetHref = dragTargetRef.current;

    pointerIdRef.current = null;
    didDragRef.current = false;
    dragTargetRef.current = null;
    setIsPressed(false);
    setIsDragging(false);
    setDragX(null);

    if (navRef.current?.hasPointerCapture(event.pointerId)) {
      try {
        navRef.current.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore
      }
    }

    if (!wasDragging) return;

    // Suppress the starting <Link>'s synthetic click across iOS Safari & desktop
    suppressNextClickRef.current = true;
    if (suppressTimerRef.current) clearTimeout(suppressTimerRef.current);
    suppressTimerRef.current = setTimeout(() => {
      suppressNextClickRef.current = false;
    }, 100);

    if (cancelled || !targetHref) {
      setTapped(null);
      return;
    }

    if (targetHref !== current) {
      if (onNavigate) {
        onNavigate(targetHref);
      } else {
        router.push(targetHref);
      }
    } else {
      setTapped(null);
    }
  };

  const isLiquidActive = isPressed || isDragging || isTraveling;
  const activeLensX = dragX ?? lens?.x ?? null;

  return (
    <>
      <div aria-hidden="true" className={CLEARANCE} />

      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-20 mx-auto h-[calc(env(safe-area-inset-bottom)+4.5rem)] max-w-app bg-gradient-to-t from-jumpa-white via-jumpa-white/75 to-transparent"
      />

      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-20 mx-auto flex max-w-app items-center gap-4 px-4.5 pb-safe">
        <nav
          ref={navRef}
          onPointerDown={handleNavPointerDown}
          onPointerMove={handleNavPointerMove}
          onPointerUp={(event) => finishDrag(event, false)}
          onPointerCancel={(event) => finishDrag(event, true)}
          className={cn(
            "pointer-events-auto relative isolate flex h-15 flex-1 touch-none items-center justify-between gap-1 overflow-hidden rounded-pill px-1.5",
            "bg-jumpa-white/72 backdrop-blur-xl backdrop-saturate-180",
            "border border-white/80",
            "shadow-[0_10px_32px_rgba(23,12,46,0.10),0_2px_6px_rgba(23,12,46,0.04),inset_0_1.5px_0_rgba(255,255,255,0.95),inset_0_-1px_0_rgba(143,18,255,0.07)]",
          )}
        >
          {activeLensX !== null && lens !== null && open >= 0 ? (
            <span
              aria-hidden="true"
              style={{
                width: `${lens.width}px`,
                transform: `translate3d(calc(${activeLensX}px - 50%), -50%, 0) scale(${
                  isLiquidActive ? "1.12, 1.08" : "1, 1"
                })`,
                transitionTimingFunction: "cubic-bezier(0.34, 1.4, 0.64, 1)",
              }}
              className={cn(
                "pointer-events-none absolute top-1/2 left-0 z-0 h-12 rounded-pill motion-reduce:transition-none",
                hasMeasured &&
                  (isDragging
                    ? "transition-[width,background,box-shadow] duration-150"
                    : "transition-[transform,width,background,box-shadow] duration-300"),
                isLiquidActive
                  ? "bg-gradient-to-br from-white/75 via-jumpa-primary-600/8 to-white/40 backdrop-blur-md backdrop-saturate-200 shadow-[0_6px_20px_rgba(143,18,255,0.20),inset_0_1.5px_1px_rgba(255,255,255,0.98),inset_0_-1.5px_2px_rgba(143,18,255,0.18),0_0_0_1px_rgba(143,18,255,0.22)]"
                  : "bg-gradient-to-br from-white/85 via-jumpa-primary-600/6 to-jumpa-primary-600/12 shadow-[0_4px_14px_rgba(143,18,255,0.14),inset_0_1.5px_1px_rgba(255,255,255,0.95),inset_0_-1px_1px_rgba(143,18,255,0.12),0_0_0_1px_rgba(143,18,255,0.14)]",
              )}
            >
              <span className="pointer-events-none absolute inset-x-3 top-1 h-2.5 rounded-full bg-gradient-to-b from-white/90 to-transparent opacity-80" />
            </span>
          ) : null}

          {tabs.map(({ label, href, Icon, ActiveIcon, soon }, index) => {
            if (soon) {
              return (
                <span
                  key={label}
                  aria-disabled="true"
                  className={TAB}
                >
                  <span
                    className={cn(
                      "flex flex-col items-center gap-0.5 text-jumpa-grey-500",
                      SOON,
                    )}
                  >
                    <Icon className="size-5.5" />
                    <span className={LABEL}>{label}</span>
                  </span>
                  <span className="sr-only">(coming soon)</span>
                  <SoonTag className="-top-0.5 left-1/2" />
                </span>
              );
            }

            const active = index === open;
            const Glyph = active ? ActiveIcon : Icon;

            return (
              <Link
                key={label}
                ref={(node) => {
                  tabRefs.current[index] = node;
                }}
                href={href}
                prefetch={true}
                draggable={false}
                onClick={(event) => {
                  if (suppressNextClickRef.current) {
                    event.preventDefault();
                    suppressNextClickRef.current = false;
                    return;
                  }
                  triggerHaptic("light");
                  if (event.metaKey || event.ctrlKey) return;
                  setTapped(href);
                  if (onNavigate) {
                    event.preventDefault();
                    onNavigate(href);
                  }
                }}
                aria-current={current === href ? "page" : undefined}
                className={cn(
                  TAB,
                  "tap active:scale-95 transition-colors duration-200",
                  active ? "text-jumpa-violet-920" : "text-jumpa-grey-500",
                )}
              >
                <Glyph
                  className={cn(
                    "size-5.5 transition-transform duration-200",
                    active && "text-jumpa-primary-600 scale-105",
                  )}
                />
                <span className={LABEL}>{label}</span>
              </Link>
            );
          })}
        </nav>

        {chatHref ? (
          <Link
            href={chatHref}
            prefetch={true}
            aria-label="Chat"
            onClick={(event) => {
              triggerHaptic("light");
              if (!onNavigate || event.metaKey || event.ctrlKey) return;
              event.preventDefault();
              onNavigate(chatHref);
            }}
            className={cn("tap active:scale-90", CHAT)}
          >
            <MessageCircleDotsIcon className="size-7" />
          </Link>
        ) : (
          <span aria-disabled="true" className="pointer-events-auto relative">
            <span className={cn(CHAT, SOON)}>
              <MessageCircleDotsIcon className="size-7" />
            </span>
            <span className="sr-only">Chat (coming soon)</span>
            <SoonTag className="top-0 right-2.25" />
          </span>
        )}
      </div>
    </>
  );
}
