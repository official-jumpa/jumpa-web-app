import { headers } from "next/headers";
import { getCanonicalCountryName } from "@/lib/countries";
import { getRedisClient } from "@/lib/redis";

const IP_GEO_CACHE_TTL_SEC = 7 * 24 * 60 * 60; // 7 days
const ipGeoMemoryCache = new Map<string, { value: string; expiresAt: number }>();

export function isPrivateIp(ip?: string | null): boolean {
  if (!ip) return true;
  const clean = ip.split(",")[0]?.trim() || "";
  return (
    !clean ||
    clean === "::1" ||
    clean === "localhost" ||
    clean === "Unknown IP" ||
    clean.startsWith("127.") ||
    clean.startsWith("10.") ||
    clean.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(clean)
  );
}

/**
 * Resolves a public IP address to `"City, Country"` (e.g. `"Lagos, Nigeria"`).
 * Uses in-memory + Redis (7-day TTL) caching before calling ipwho.is.
 * Returns `"Local device"` for private/loopback IPs and `null` on lookup failure.
 */
export async function resolveIpLocation(
  rawIp?: string | null,
): Promise<string | null> {
  const ip = rawIp?.split(",")[0]?.trim() || "";
  if (isPrivateIp(ip)) return "Local device";

  const now = Date.now();
  const mem = ipGeoMemoryCache.get(ip);
  if (mem && mem.expiresAt > now) return mem.value;

  const redisKey = `ip_geo:${ip}`;
  const redis = getRedisClient();
  if (redis) {
    try {
      const cached = await redis.get(redisKey);
      if (cached) {
        ipGeoMemoryCache.set(ip, { value: cached, expiresAt: now + 60 * 60 * 1000 });
        return cached;
      }
    } catch {
      // Fail open on Redis errors
    }
  }

  try {
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.success) return null;

    const label = [data.city, data.country].filter(Boolean).join(", ").trim();
    if (!label) return null;

    ipGeoMemoryCache.set(ip, { value: label, expiresAt: now + 60 * 60 * 1000 });
    if (redis) {
      redis.set(redisKey, label, "EX", IP_GEO_CACHE_TTL_SEC).catch(() => {});
    }
    return label;
  } catch {
    return null;
  }
}

/**
 * Resolves the current request's `"City, Country"`, preferring instant edge
 * headers (Vercel/Cloudflare) before falling back to `resolveIpLocation(ip)`.
 */
export async function detectRequestLocation(
  fallbackIp?: string | null,
): Promise<string | null> {
  try {
    const reqHeaders = await headers();
    const rawCity = reqHeaders.get("x-vercel-ip-city") || reqHeaders.get("cf-ipcity");
    const rawCountry =
      reqHeaders.get("x-vercel-ip-country") ||
      reqHeaders.get("cf-ipcountry") ||
      reqHeaders.get("cloudfront-viewer-country");

    if (rawCountry && rawCountry.length === 2 && rawCountry !== "XX" && rawCountry !== "T1") {
      const country = getCountryNameFromCode(rawCountry.toUpperCase());
      const city = rawCity ? decodeURIComponent(rawCity).trim() : "";
      if (city && country) return `${city}, ${country}`;
      if (country) return country;
    }
  } catch {
    // headers() unavailable outside request context
  }

  return resolveIpLocation(fallbackIp);
}

/**
 * Converts a 2-letter ISO country code (e.g. "NG", "US") or alias to full English country name.
 */
export function getCountryNameFromCode(code: string): string {
  return getCanonicalCountryName(code) || code.trim();
}

/**
 * Auto-detects the user's country.
 * Prioritizes:
 * 1. Reverse proxy / CDN edge headers (Vercel, Cloudflare, CloudFront).
 * 2. Client public IP from x-forwarded-for or x-real-ip via api.country.is.
 * 3. Outbound public IP lookup via api.country.is (for local development or proxies).
 * 4. Fallback public IP lookup via ipwho.is.
 *
 * Always returns the full country name (e.g. "Nigeria", "United States", "Ghana").
 */
export async function detectUserCountry(): Promise<string | null> {
  let detectedCode: string | null = null;
  let source = "unknown";

  try {
    let reqHeaders: Headers | null = null;
    try {
      reqHeaders = await headers();
    } catch {
      // headers() may fail outside request context
    }

    // 1. Edge / reverse proxy headers (instant, zero overhead in production)
    if (reqHeaders) {
      const proxyCountry =
        reqHeaders.get("x-vercel-ip-country") ||
        reqHeaders.get("cf-ipcountry") ||
        reqHeaders.get("cloudfront-viewer-country") ||
        reqHeaders.get("x-country-code");

      if (
        proxyCountry &&
        proxyCountry.length === 2 &&
        proxyCountry !== "XX" &&
        proxyCountry !== "T1"
      ) {
        detectedCode = proxyCountry.toUpperCase();
        source = "edge-header";
      }

      // 2. Client IP geolocation lookup (if forwarded header exists and has public IP)
      if (!detectedCode) {
        const forwarded = reqHeaders.get("x-forwarded-for");
        const rawIp = forwarded?.split(",")[0]?.trim() || reqHeaders.get("x-real-ip");

        if (
          rawIp &&
          !rawIp.startsWith("127.") &&
          !rawIp.startsWith("192.168.") &&
          !rawIp.startsWith("10.") &&
          !rawIp.startsWith("172.16.") &&
          rawIp !== "::1" &&
          rawIp !== "localhost"
        ) {
          try {
            const res = await fetch(`https://api.country.is/${rawIp}`, {
              signal: AbortSignal.timeout(2500),
            });
            if (res.ok) {
              const data = await res.json();
              if (data?.country && data.country.length === 2) {
                detectedCode = data.country.toUpperCase();
                source = `client-ip (${rawIp})`;
              }
            }
          } catch {
            // ignore lookup error and proceed to public IP fallback
          }
        }
      }
    }

    // 3. Outbound public IP lookup (accurate for local dev & server environments)
    if (!detectedCode) {
      try {
        const res = await fetch("https://api.country.is", {
          signal: AbortSignal.timeout(2500),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.country && data.country.length === 2) {
            detectedCode = data.country.toUpperCase();
            source = `public-ip (${data.ip || "unknown"})`;
          }
        }
      } catch {
        // proceed to secondary fallback
      }
    }

    // 4. Secondary fallback via ipwho.is
    if (!detectedCode) {
      try {
        const res = await fetch("https://ipwho.is/", {
          signal: AbortSignal.timeout(2500),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.country_code && data.country_code.length === 2) {
            detectedCode = data.country_code.toUpperCase();
            source = `ipwho.is (${data.ip || "unknown"})`;
          }
        }
      } catch {
        // ignore
      }
    }
  } catch (err) {
    console.warn("[Location Detection] Error detecting country:", err);
  }

  if (detectedCode) {
    const fullName = getCountryNameFromCode(detectedCode);
    console.log(`[Location Detection] Detected: ${fullName} (${detectedCode}) via ${source}`);
    return fullName;
  }

  return null;
}
