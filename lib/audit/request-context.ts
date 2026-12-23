/**
 * Jumpa Audit — Canonical Request, Device & Geolocation Telemetry Extractor
 *
 * Single source of truth for capturing immutable device and location proof on
 * financial transactions and security-sensitive events.
 *
 * Hosting-agnostic 4-tier geolocation waterfall:
 *   1. Edge / CDN headers (Vercel, Cloudflare, CloudFront) — 0ms
 *   2. Redis structured IP geo cache (`ip_geo_v2:<ip>`, 7-day TTL) — <5ms
 *   3. Non-blocking background IP lookup (`ipwho.is` -> `api.country.is` fallback)
 *      on cache miss — 0ms added to transaction latency
 *   4. Passive browser GPS (`x-jumpa-geo` / `jumpa_geo` cookie) when permission
 *      is already granted, stored separately under `location.gps`
 */

import { getCountryNameFromCode, isPrivateIp } from "@/lib/location";
import { getRedisClient } from "@/lib/redis";
import { parseUserAgent } from "@/lib/user-agent";

export type AuditSource = "user_request" | "system";

export interface GpsSnapshot {
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  capturedAt?: Date | null;
}

export interface AuditLocation {
  city?: string | null;
  region?: string | null;
  country?: string | null;
  countryCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  label?: string | null;
  provider?:
    | "vercel_edge"
    | "cloudflare_edge"
    | "cloudfront_edge"
    | "ip_cache"
    | "ip_lookup"
    | "pending_enrichment"
    | "local"
    | "unknown";
  gps?: GpsSnapshot | null;
}

export interface AuditDevice {
  id?: string | null;
  label?: string | null;
  type?: "mobile" | "tablet" | "desktop" | "unknown";
  os?: string | null;
  browser?: string | null;
  userAgent?: string | null;
  timezone?: string | null;
  surface?: "pwa" | "web" | "mobile_app" | "unknown";
}

export interface TransactionAuditContext {
  source: AuditSource;
  /** Identifies non-user origins: e.g. "webhook:aella_deposit", "worker:deposit_sync". */
  systemOrigin?: string | null;
  sessionId?: string | null;
  ip?: string | null;
  location?: AuditLocation;
  device?: AuditDevice;
  capturedAt: Date;
}

export interface ResolvedIpGeo {
  city: string | null;
  region: string | null;
  country: string | null;
  countryCode: string | null;
  latitude: number | null;
  longitude: number | null;
  label: string | null;
}

const IP_GEO_V2_TTL_SEC = 7 * 24 * 60 * 60; // 7 days
const GPS_MAX_AGE_MS = 30 * 60 * 1000; // reject GPS cookies older than 30 minutes
const ipGeoV2MemCache = new Map<string, { value: ResolvedIpGeo; expiresAt: number }>();

export function systemAuditContext(origin: string): TransactionAuditContext {
  return {
    source: "system",
    systemOrigin: origin,
    capturedAt: new Date(),
  };
}

function readCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]+)`));
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]).trim() || null;
  } catch {
    return match[1].trim() || null;
  }
}

function safeDecodeHeader(val: string | null): string | null {
  if (!val) return null;
  try {
    return decodeURIComponent(val).trim() || null;
  } catch {
    return val.trim() || null;
  }
}

function parseCoord(val: string | null): number | null {
  if (!val) return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

/**
 * Parse `lat,lon,accuracyMeters,timestampMs` from `x-jumpa-geo` header or `jumpa_geo` cookie.
 * Rejects malformed values or stale timestamps (>30 minutes old).
 */
export function parseGpsPayload(
  raw: string | null | undefined,
  nowMs = Date.now(),
): GpsSnapshot | null {
  if (!raw) return null;
  const parts = raw.split(",").map((s) => s.trim());
  if (parts.length < 2) return null;

  const latitude = Number(parts[0]);
  const longitude = Number(parts[1]);
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }

  const accuracyRaw = parts[2] !== undefined ? Number(parts[2]) : null;
  const accuracyMeters =
    accuracyRaw !== null && Number.isFinite(accuracyRaw) && accuracyRaw >= 0
      ? accuracyRaw
      : null;

  let capturedAt: Date | null = null;
  if (parts[3]) {
    const ts = Number(parts[3]);
    if (!Number.isFinite(ts)) return null;
    // Reject stale (>30m) or implausibly future (>5m) timestamps
    if (nowMs - ts > GPS_MAX_AGE_MS || ts - nowMs > 5 * 60 * 1000) {
      return null;
    }
    capturedAt = new Date(ts);
  }

  return { latitude, longitude, accuracyMeters, capturedAt };
}

/**
 * Resolve structured IP geolocation (`city`, `region`, `country`, `countryCode`, `lat`, `lon`, `label`)
 * using in-memory + Redis (7-day TTL) caching before querying `ipwho.is` (with `api.country.is` fallback).
 */
export async function resolveIpGeoDetails(
  rawIp?: string | null,
): Promise<ResolvedIpGeo | null> {
  const ip = rawIp?.split(",")[0]?.trim() || "";
  if (!ip || isPrivateIp(ip)) return null;

  const now = Date.now();
  const mem = ipGeoV2MemCache.get(ip);
  if (mem && mem.expiresAt > now) return mem.value;

  const redisKey = `ip_geo_v2:${ip}`;
  const redis = getRedisClient();
  if (redis) {
    try {
      const cached = await redis.get(redisKey);
      if (cached) {
        const parsed = JSON.parse(cached) as ResolvedIpGeo;
        ipGeoV2MemCache.set(ip, { value: parsed, expiresAt: now + 60 * 60 * 1000 });
        return parsed;
      }
    } catch {
      // Fail open on Redis errors
    }
  }

  let resolved: ResolvedIpGeo | null = null;

  // Primary: ipwho.is (returns city, region, country, country_code, lat, lon)
  try {
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      signal: AbortSignal.timeout(2500),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.success) {
        const countryCode =
          typeof data.country_code === "string" && data.country_code.length === 2
            ? data.country_code.toUpperCase()
            : null;
        const country =
          (countryCode ? getCountryNameFromCode(countryCode) : null) ||
          (typeof data.country === "string" ? data.country.trim() : null);
        const city = typeof data.city === "string" && data.city.trim() ? data.city.trim() : null;
        const region =
          typeof data.region === "string" && data.region.trim() ? data.region.trim() : null;
        const label = [city, country].filter(Boolean).join(", ") || country || null;

        resolved = {
          city,
          region,
          country,
          countryCode,
          latitude: Number.isFinite(Number(data.latitude)) ? Number(data.latitude) : null,
          longitude: Number.isFinite(Number(data.longitude)) ? Number(data.longitude) : null,
          label,
        };
      }
    }
  } catch {
    // Fall through to secondary provider
  }

  // Fallback: api.country.is (country code only)
  if (!resolved) {
    try {
      const res = await fetch(`https://api.country.is/${encodeURIComponent(ip)}`, {
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        const data = await res.json();
        if (typeof data?.country === "string" && data.country.length === 2) {
          const countryCode = data.country.toUpperCase();
          const country = getCountryNameFromCode(countryCode);
          resolved = {
            city: null,
            region: null,
            country,
            countryCode,
            latitude: null,
            longitude: null,
            label: country,
          };
        }
      }
    } catch {
      // Ignore lookup failure
    }
  }

  if (resolved) {
    ipGeoV2MemCache.set(ip, { value: resolved, expiresAt: now + 60 * 60 * 1000 });
    if (redis) {
      redis.set(redisKey, JSON.stringify(resolved), "EX", IP_GEO_V2_TTL_SEC).catch(() => {});
    }
  }

  return resolved;
}

/**
 * Captures an immutable request/device/location snapshot from an explicit Request/Headers
 * or Next.js `headers()`. Never throws and never blocks on slow external geo APIs.
 */
export async function captureRequestAuditContext(options?: {
  req?: { headers: Headers | { get(key: string): string | null } };
  headers?: Headers | { get(key: string): string | null };
  sessionId?: string | null;
  ipOverride?: string | null;
  userAgentOverride?: string | null;
  /** Skip Redis lookup (useful in pure unit tests). */
  skipCacheLookup?: boolean;
}): Promise<TransactionAuditContext> {
  let h: { get(key: string): string | null } | null =
    options?.headers ?? options?.req?.headers ?? null;

  if (!h) {
    try {
      const { headers } = await import("next/headers");
      h = await headers();
    } catch {
      // Called outside an HTTP request context (e.g., cron job, background worker, script)
      return systemAuditContext("no_request_context");
    }
  }

  const forwarded = h.get("x-forwarded-for");
  const ip =
    options?.ipOverride?.split(",")[0]?.trim() ||
    forwarded?.split(",")[0]?.trim() ||
    h.get("cf-connecting-ip")?.trim() ||
    h.get("fly-client-ip")?.trim() ||
    h.get("x-real-ip")?.trim() ||
    null;

  const ua = options?.userAgentOverride || h.get("user-agent") || null;
  const parsedUa = parseUserAgent(ua || undefined);
  const cookieHeader = h.get("cookie");

  const deviceId =
    h.get("x-jumpa-device-id")?.trim() ||
    readCookie(cookieHeader, "jumpa_device_id");
  const timezone =
    h.get("x-jumpa-tz")?.trim() || readCookie(cookieHeader, "jumpa_tz");
  const rawSurface =
    h.get("x-jumpa-surface")?.trim() ||
    readCookie(cookieHeader, "jumpa_surface");
  const surface: AuditDevice["surface"] =
    rawSurface === "pwa" || rawSurface === "web" || rawSurface === "mobile_app"
      ? rawSurface
      : "unknown";

  const gps = parseGpsPayload(
    h.get("x-jumpa-geo") || readCookie(cookieHeader, "jumpa_geo"),
  );

  // Tier 1: Edge / CDN headers (0ms)
  const vercelCountry = h.get("x-vercel-ip-country");
  const cfCountry = h.get("cf-ipcountry");
  const cfFrontCountry = h.get("cloudfront-viewer-country");
  const rawCountry = vercelCountry || cfCountry || cfFrontCountry;

  let location: AuditLocation;
  if (
    rawCountry &&
    rawCountry.length === 2 &&
    rawCountry !== "XX" &&
    rawCountry !== "T1"
  ) {
    const countryCode = rawCountry.toUpperCase();
    const country = getCountryNameFromCode(countryCode);
    const city = safeDecodeHeader(
      h.get("x-vercel-ip-city") ||
        h.get("cf-ipcity") ||
        h.get("cloudfront-viewer-city"),
    );
    const region = safeDecodeHeader(
      h.get("x-vercel-ip-country-region") ||
        h.get("cf-region") ||
        h.get("cloudfront-viewer-country-region-name"),
    );
    const latitude = parseCoord(
      h.get("x-vercel-ip-latitude") ||
        h.get("cf-iplatitude") ||
        h.get("cloudfront-viewer-latitude"),
    );
    const longitude = parseCoord(
      h.get("x-vercel-ip-longitude") ||
        h.get("cf-iplongitude") ||
        h.get("cloudfront-viewer-longitude"),
    );
    const provider: AuditLocation["provider"] = vercelCountry
      ? "vercel_edge"
      : cfCountry
        ? "cloudflare_edge"
        : "cloudfront_edge";

    location = {
      city,
      region,
      country,
      countryCode,
      latitude,
      longitude,
      label: [city, country].filter(Boolean).join(", ") || country,
      provider,
      ...(gps ? { gps } : {}),
    };
  } else if (isPrivateIp(ip)) {
    location = {
      label: "Local device",
      provider: "local",
      ...(gps ? { gps } : {}),
    };
  } else if (ip) {
    // Tier 2: Fast in-memory / Redis cache (<5ms)
    let cached: ResolvedIpGeo | null = null;
    if (!options?.skipCacheLookup) {
      const mem = ipGeoV2MemCache.get(ip);
      if (mem && mem.expiresAt > Date.now()) {
        cached = mem.value;
      } else {
        try {
          const rawCached = await getRedisClient()?.get(`ip_geo_v2:${ip}`);
          if (rawCached) {
            cached = JSON.parse(rawCached) as ResolvedIpGeo;
            ipGeoV2MemCache.set(ip, {
              value: cached,
              expiresAt: Date.now() + 60 * 60 * 1000,
            });
          }
        } catch {
          // Fail open
        }
      }
    }

    if (cached) {
      location = {
        ...cached,
        provider: "ip_cache",
        ...(gps ? { gps } : {}),
      };
    } else {
      // Tier 3: Never block checkout — mark for async background enrichment
      location = {
        label: null,
        provider: "pending_enrichment",
        ...(gps ? { gps } : {}),
      };
    }
  } else {
    location = {
      label: null,
      provider: "unknown",
      ...(gps ? { gps } : {}),
    };
  }

  return {
    source: "user_request",
    sessionId: options?.sessionId ?? null,
    ip,
    location,
    device: {
      id: deviceId,
      label: parsedUa.deviceLabel,
      type: parsedUa.deviceType,
      os: parsedUa.os,
      browser: parsedUa.browser,
      userAgent: ua,
      timezone,
      surface,
    },
    capturedAt: new Date(),
  };
}

/**
 * Tier 3 background enrichment: resolves IP geolocation after a transaction is saved
 * and patches `audit.location.*` via dot-paths so `audit.location.gps` is preserved.
 */
export async function enrichTransactionAuditLocation(
  txId: string,
  ip: string,
): Promise<void> {
  try {
    const resolved = await resolveIpGeoDetails(ip);
    if (!resolved) return;

    const { connectDB } = await import("@/lib/db");
    const { Transaction } = await import("@/models/Transaction");
    await connectDB();

    await Transaction.updateOne(
      { _id: txId },
      {
        $set: {
          "audit.location.city": resolved.city,
          "audit.location.region": resolved.region,
          "audit.location.country": resolved.country,
          "audit.location.countryCode": resolved.countryCode,
          "audit.location.latitude": resolved.latitude,
          "audit.location.longitude": resolved.longitude,
          "audit.location.label": resolved.label,
          "audit.location.provider": "ip_lookup",
        },
      },
    );
  } catch (err) {
    console.warn("[Audit] Async IP geo enrichment failed:", err);
  }
}
