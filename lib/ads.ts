import type { AdEventInput } from "@/lib/validations/ads.validation";

/**
 * Fire-and-forget ad analytics. `keepalive` lets the request finish even when
 * the click navigates away, and failures are swallowed so tracking can never
 * break the screen.
 */
export function trackAdEvent(event: AdEventInput): void {
  try {
    void fetch("/api/v1/ads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(event),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Tracking is best-effort.
  }
}
