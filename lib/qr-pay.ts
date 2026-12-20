/**
 * Encode and decode Jumpa QR payment payloads.
 *
 * Jumpa Pay QR codes use a universal web URL so scanning with either Jumpa's
 * in-app scanner or a phone's native camera resolves cleanly:
 *   https://usejumpa.com/send/qr?tag=martins@jumpa
 *   https://usejumpa.com/send/qr?tag=martins@jumpa&amount=5000&currency=NGN
 */

import { extractJumpaHandle, formatJumpaTag } from "@/lib/jumpa-tag";

export const QR_PAY_PREFILL_KEY = "jumpa_qr_send_prefill";

export const QR_PAY_CURRENCIES = ["NGN", "USD", "USDC"] as const;
export type QrPayCurrency = (typeof QR_PAY_CURRENCIES)[number];

export type ParsedQrPayload =
  | {
      kind: "jumpa";
      /** Normalized without leading "@" (e.g. "ademola.jumpa"). */
      tag: string;
      /** Display handle with leading "@" (e.g. "@ademola.jumpa"). */
      handle: string;
      amount?: string;
      currency?: string;
    }
  | {
      kind: "wallet";
      address: string;
    }
  | {
      kind: "unknown";
      raw: string;
    };

/** Canonical Jumpa tag without leading "@" for URLs (e.g. "martins.jumpa"). */
export function normalizeJumpaTag(raw: string): string {
  const handle = extractJumpaHandle(raw);
  return handle ? `${handle}.jumpa` : "";
}

export function formatJumpaHandle(raw: string): string {
  return formatJumpaTag(raw);
}

/** Build the QR string for the "Pay Me" card. */
export function buildJumpaPayQr({
  tag,
  amount,
  currency,
}: {
  tag: string;
  amount?: string;
  currency?: string;
}): string {
  const cleanTag = normalizeJumpaTag(tag);
  const url = new URL("https://usejumpa.com/send/qr");
  url.searchParams.set("tag", cleanTag);

  const cleanAmount = (amount ?? "").replace(/,/g, "").trim();
  if (cleanAmount && Number(cleanAmount) > 0) {
    url.searchParams.set("amount", cleanAmount);
    if (currency) url.searchParams.set("currency", currency.toUpperCase());
  }
  return url.toString();
}

const WALLET_ADDRESS_RE =
  /^(G[A-Z2-7]{55}|0x[a-fA-F0-9]{40}|T[1-9A-HJ-NP-Za-km-z]{33}|[1-9A-HJ-NP-Za-km-z]{32,44})$/;

/** Parse any scanned QR string into a Jumpa Pay request, a crypto wallet address, or unknown. */
export function parseQrPayload(raw: string): ParsedQrPayload {
  const text = raw.trim();
  if (!text) return { kind: "unknown", raw: "" };

  // 1. Jumpa web / deep-link URL: https://jumpa.xyz/pay?tag=... or jumpa://pay?tag=...
  try {
    const url = new URL(text);
    const isJumpaUrl =
      url.protocol === "jumpa:" ||
      url.hostname.endsWith("jumpa.xyz") ||
      url.hostname.endsWith("usejumpa.com") ||
      url.pathname.startsWith("/send/qr") ||
      url.pathname.startsWith("/pay");
    const tagParam = url.searchParams.get("tag") || url.searchParams.get("to");
    if (isJumpaUrl && tagParam) {
      const tag = normalizeJumpaTag(tagParam);
      if (tag) {
        const amt = url.searchParams.get("amount")?.trim() || undefined;
        const cur = url.searchParams.get("currency")?.trim().toUpperCase() || undefined;
        return {
          kind: "jumpa",
          tag,
          handle: formatJumpaHandle(tag),
          ...(amt && Number(amt) > 0 ? { amount: amt } : {}),
          ...(cur ? { currency: cur } : {}),
        };
      }
    }
  } catch {
    // Not a URL — check tag / wallet formats below.
  }

  // 2. Bare Jumpa tag: "martins@jumpa", "@barry.jumpa", or "barry.jumpa"
  if (
    /^[a-zA-Z0-9._-]+@jumpa$/i.test(text) ||
    /^@?[a-zA-Z0-9._-]+\.jumpa$/i.test(text) ||
    /^@[a-zA-Z0-9._-]{2,40}$/.test(text)
  ) {
    const tag = normalizeJumpaTag(text);
    return { kind: "jumpa", tag, handle: formatJumpaHandle(tag) };
  }

  // 3. Crypto URI (stellar:G..., ethereum:0x..., solana:...) or bare wallet address
  const uri = text.match(/^(?!https?:)[a-z][a-z0-9+.-]*:([^?#@\s]+)/i);
  const candidate = (uri ? uri[1] : text).trim();
  if (WALLET_ADDRESS_RE.test(candidate)) {
    return { kind: "wallet", address: candidate };
  }

  return { kind: "unknown", raw: text };
}
