"use client";

/**
 * Tracks the in-app navigation stack (pathname + search) so multi-entry
 * screens (like `/rates` or `/kyc`, whose fallback is `/home`) know which
 * screen opened them — without ever relying on fragile `router.back()` calls
 * that desync with browser history and cause infinite loops.
 */
const MAX_STACK = 50;
const stack: string[] = [];

function normalizeUrl(url: string): string {
  if (!url) return "/";
  try {
    const parsed = new URL(url, "http://localhost");
    const cleanPath =
      parsed.pathname.length > 1 && parsed.pathname.endsWith("/")
        ? parsed.pathname.slice(0, -1)
        : parsed.pathname;
    return `${cleanPath}${parsed.search}`;
  } catch {
    return url;
  }
}

/** True if `candidate` is a deeper child route or query-param sub-screen of `current`. */
function isChildOf(candidate: string, current: string): boolean {
  const [candPath, candQuery = ""] = candidate.split("?");
  const [currPath, currQuery = ""] = current.split("?");

  if (candPath === currPath && !currQuery && Boolean(candQuery)) {
    return true;
  }
  if (currPath !== "/" && candPath.startsWith(`${currPath}/`)) {
    return true;
  }
  return false;
}

/** Called on every route/query change by AppColumn. */
export function recordVisit(url: string): void {
  const normalized = normalizeUrl(url);
  const top = stack[stack.length - 1];
  if (top === normalized) return;

  // Unwind if returning to an earlier screen already on the stack
  const existingIdx = stack.lastIndexOf(normalized);
  if (existingIdx !== -1) {
    stack.splice(existingIdx + 1);
    return;
  }

  stack.push(normalized);
  if (stack.length > MAX_STACK) {
    stack.shift();
  }
}

export function hasInAppHistory(): boolean {
  return stack.length >= 2;
}

/**
 * Computes the deterministic destination URL for a Back action:
 * - For hierarchical screens with a specific parent `fallbackHref` (anything other than `/home`),
 *   ALWAYS navigates directly to `fallbackHref` (zero chance of bouncing back into a child screen).
 * - For multi-entry screens whose fallback is `/home` (e.g. `/rates`, `/kyc`),
 *   returns the screen that opened it (e.g. `/profile` or `/profile/settings`) if safe,
 *   otherwise falls back to `/home`.
 */
export function resolveBackTarget(fallbackHref: string): string {
  const fallback = normalizeUrl(fallbackHref);
  const current = stack[stack.length - 1] ?? "";

  // Hierarchical screens with an explicit non-root parent (anything other than "/" or "/home")
  // or top-level `/profile` always step straight up to `fallback`.
  const isRootFallback = fallback === "/home" || fallback === "/";
  if (!isRootFallback || current === "/profile") {
    return fallback;
  }

  // Multi-entry screen with a root fallback ("/" or "/home"): return to the screen that opened it
  // (e.g. "/legal" -> "/privacy" -> back to "/legal"; "/profile/settings" -> "/rates" -> back to "/profile/settings").
  if (stack.length >= 2) {
    const previous = stack[stack.length - 2];
    if (previous && previous !== current && !isChildOf(previous, current)) {
      return previous;
    }
  }

  return fallback;
}
