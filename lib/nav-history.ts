"use client";

/**
 * Tracks the in-app navigation stack (pathname + search) so multi-entry
 * screens (like `/rates`, `/kyc`, `/privacy`) return to the screen that opened
 * them — without ever relying on fragile `router.back()` calls or bouncing back
 * into child screens or redirect-gated routes.
 */
const MAX_STACK = 50;
/** Entries replaced faster than this are treated as redirect hops, not real screens. */
const REDIRECT_HOP_MS = 800;

/** Routes that immediately redirect unverified users to `/kyc` — never step back into them from `/kyc`. */
const KYC_GATED_PATHS = new Set(["/ngn-account", "/usd-account"]);

const stack: { url: string; at: number }[] = [];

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

function pathnameOf(url: string): string {
  return url.split("?")[0] || "/";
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

/** Called on every route/query change by NavHistoryTracker. */
export function recordVisit(url: string): void {
  const normalized = normalizeUrl(url);
  const now = Date.now();
  const top = stack[stack.length - 1];
  if (top?.url === normalized) return;

  // Unwind if returning to an earlier screen already on the stack
  const existingIdx = stack.findIndex((item) => item.url === normalized);
  if (existingIdx !== -1) {
    stack.splice(existingIdx + 1);
    return;
  }

  // If the previous screen redirected immediately (<800ms), replace that hop
  // so pressing Back skips the redirect gate instead of looping into it.
  if (top && now - top.at < REDIRECT_HOP_MS && stack.length >= 2) {
    stack[stack.length - 1] = { url: normalized, at: now };
    return;
  }

  stack.push({ url: normalized, at: now });
  if (stack.length > MAX_STACK) {
    stack.shift();
  }
}

export function hasInAppHistory(): boolean {
  return stack.length >= 2;
}

/**
 * Computes the deterministic destination URL for a Back action:
 * - For hierarchical screens with an explicit non-root parent (anything other than "/" or "/home"),
 *   ALWAYS navigates straight up to `fallbackHref`.
 * - For multi-entry screens with a root fallback ("/" or "/home"), walks backward through the stack
 *   to find the nearest safe screen (skipping self, child screens, and redirect-gated routes like
 *   `/ngn-account` when leaving `/kyc`).
 */
export function resolveBackTarget(fallbackHref: string): string {
  const fallback = normalizeUrl(fallbackHref);
  const current = stack[stack.length - 1]?.url ?? "";
  const currentPath = pathnameOf(current);

  const isRootFallback = fallback === "/home" || fallback === "/";
  if (!isRootFallback || currentPath === "/profile") {
    return fallback;
  }

  for (let i = stack.length - 2; i >= 0; i -= 1) {
    const candidate = stack[i].url;
    if (!candidate || candidate === current) continue;
    if (isChildOf(candidate, current)) continue;
    if (currentPath === "/kyc" && KYC_GATED_PATHS.has(pathnameOf(candidate))) {
      continue;
    }
    return candidate;
  }

  return fallback;
}
