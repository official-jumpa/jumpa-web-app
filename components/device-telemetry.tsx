"use client";

import { useEffect } from "react";

const ONE_YEAR_SEC = 60 * 60 * 24 * 365;
const GPS_COOKIE_TTL_SEC = 60 * 15; // 15 minutes so stale coordinates expire quickly

function setCookie(name: string, value: string, maxAgeSec: number) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSec}; SameSite=Lax${secure}`;
}

/**
 * Sets lightweight, strictly-necessary client-only telemetry cookies
 * (IANA timezone, app surface, and passive GPS if already granted) so every
 * same-origin /api/* request carries consistent client context automatically.
 *
 * Note: `jumpa_device_id` is minted server-side as an HttpOnly cookie in `proxy.ts`
 * so it is tamper-resistant and survives Safari/Brave 7-day JS cookie caps.
 */
export function DeviceTelemetry() {
  useEffect(() => {
    try {
      // 1. Client IANA timezone (e.g. "Africa/Lagos")
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz) setCookie("jumpa_tz", tz, ONE_YEAR_SEC);

      // 2. App surface ("pwa" vs "web")
      const isPwa =
        window.matchMedia?.("(display-mode: standalone)")?.matches ||
        (window.navigator as any)?.standalone === true;
      setCookie("jumpa_surface", isPwa ? "pwa" : "web", ONE_YEAR_SEC);

      // 3. Passive GPS ONLY if permission is already granted (never triggers a browser prompt)
      if ("permissions" in navigator && "geolocation" in navigator) {
        navigator.permissions
          .query({ name: "geolocation" as PermissionName })
          .then((status) => {
            if (status.state !== "granted") return;
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                const lat = pos.coords.latitude.toFixed(6);
                const lon = pos.coords.longitude.toFixed(6);
                const acc = Math.round(pos.coords.accuracy || 0);
                setCookie(
                  "jumpa_geo",
                  `${lat},${lon},${acc},${Date.now()}`,
                  GPS_COOKIE_TTL_SEC,
                );
              },
              () => {
                // Ignore transient GPS read errors
              },
              {
                enableHighAccuracy: false,
                timeout: 5000,
                maximumAge: 5 * 60 * 1000,
              },
            );
          })
          .catch(() => {});
      }
    } catch {
      // Ignore storage/cookie restrictions in private browsing
    }
  }, []);

  return null;
}
