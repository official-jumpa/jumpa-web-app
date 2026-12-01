import * as StellarSdk from "@stellar/stellar-sdk";
import { environment } from "@/lib/environment";
import { formatOneLineError } from "@/lib/utils/api-best-practices";

export type Sep24AnchorId = "anclap" | "moneygram" | "testanchor" | "custom";

export interface Sep24AnchorPreset {
  id: Sep24AnchorId;
  name: string;
  domain: string;
  network: "mainnet" | "testnet";
  defaultAsset: string;
  description: string;
  requiresClientDomain: boolean;
}

export interface ResolvedAnchorConfig {
  domain: string;
  webAuthEndpoint: string;
  transferServerSep24: string;
  signingKey: string;
  networkPassphrase: string;
  network: "mainnet" | "testnet";
  fetchedAt: number;
}

export interface Sep10AuthResult {
  token: string;
  anchorConfig: ResolvedAnchorConfig;
}

const TOML_CACHE_TTL_MS = 5 * 60_000;
const tomlCache = new Map<string, ResolvedAnchorConfig>();

/**
 * Returns the configured SEP-24 anchor presets.
 * - `anclap`: Open mainnet SEP-24 anchor (no partner whitelisting required).
 * - `moneygram`: MoneyGram Access mainnet (requires `client_domain` allowlisting + signing key).
 * - `testanchor`: Official SDF Testnet reference anchor (open, supports USDC/XLM/SRT).
 * - `custom`: Optional extra mainnet anchor configured via `SEP24_CUSTOM_ANCHOR_DOMAIN`.
 */
export function getSep24AnchorPresets(): Sep24AnchorPreset[] {
  const presets: Sep24AnchorPreset[] = [
    {
      id: "anclap",
      name: "Anclap (Mainnet)",
      domain: environment.SEP24_ANCLAP_DOMAIN,
      network: "mainnet",
      defaultAsset: "ARS",
      description: "Live Stellar mainnet SEP-24 anchor (open SEP-10 auth)",
      requiresClientDomain: false,
    },
    {
      id: "moneygram",
      name: "MoneyGram Access",
      domain: environment.SEP24_MONEYGRAM_DOMAIN,
      network: "mainnet",
      defaultAsset: "USDC",
      description: "Cash-in / cash-out via MoneyGram (requires client_domain allowlist)",
      requiresClientDomain: true,
    },
    {
      id: "testanchor",
      name: "Stellar TestAnchor",
      domain: environment.SEP24_TESTANCHOR_DOMAIN,
      network: "testnet",
      defaultAsset: "XLM",
      description: "Official SDF SEP-24 reference anchor on Stellar Testnet",
      requiresClientDomain: false,
    },
  ];

  const customDomain = environment.SEP24_CUSTOM_ANCHOR_DOMAIN.trim();
  if (customDomain) {
    presets.unshift({
      id: "custom",
      name: customDomain,
      domain: customDomain,
      network: "mainnet",
      defaultAsset: "USDC",
      description: "Custom configured Stellar mainnet SEP-24 anchor",
      requiresClientDomain: false,
    });
  }

  return presets;
}

export function resolvePresetByIdOrDomain(
  anchorIdOrDomain?: string,
): Sep24AnchorPreset {
  const presets = getSep24AnchorPresets();
  if (!anchorIdOrDomain) return presets[0];

  const clean = anchorIdOrDomain.trim().toLowerCase();
  const byId = presets.find((p) => p.id === clean);
  if (byId) return byId;

  const byDomain = presets.find((p) => p.domain.toLowerCase() === clean);
  if (byDomain) return byDomain;

  // Allow any valid hostname to be used dynamically as a SEP-24 anchor
  const host = clean.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)) {
    return {
      id: "custom",
      name: host,
      domain: host,
      network: host.includes("test") ? "testnet" : "mainnet",
      defaultAsset: "USDC",
      description: `Dynamic SEP-24 anchor (${host})`,
      requiresClientDomain: false,
    };
  }

  return presets[0];
}

/**
 * Fetches and caches an anchor's SEP-1 `/.well-known/stellar.toml` configuration.
 */
export async function resolveAnchorConfig(
  domain: string,
  options?: { bypassCache?: boolean },
): Promise<ResolvedAnchorConfig> {
  const cleanDomain = domain
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .toLowerCase();

  const cached = tomlCache.get(cleanDomain);
  if (
    !options?.bypassCache &&
    cached &&
    Date.now() - cached.fetchedAt < TOML_CACHE_TTL_MS
  ) {
    return cached;
  }

  let toml: Record<string, unknown>;
  try {
    toml = await StellarSdk.StellarToml.Resolver.resolve(cleanDomain, {
      timeout: 10_000,
    });
  } catch (err) {
    throw new Error(
      `Could not fetch stellar.toml from ${cleanDomain}: ${formatOneLineError(err)}`,
    );
  }

  const webAuthEndpoint =
    typeof toml.WEB_AUTH_ENDPOINT === "string"
      ? toml.WEB_AUTH_ENDPOINT.replace(/\/$/, "")
      : "";
  const transferServerSep24 =
    typeof toml.TRANSFER_SERVER_SEP0024 === "string"
      ? toml.TRANSFER_SERVER_SEP0024.replace(/\/$/, "")
      : "";
  const signingKey =
    typeof toml.SIGNING_KEY === "string" ? toml.SIGNING_KEY.trim() : "";

  if (!webAuthEndpoint) {
    throw new Error(`Anchor ${cleanDomain} does not publish WEB_AUTH_ENDPOINT`);
  }
  if (!transferServerSep24) {
    throw new Error(
      `Anchor ${cleanDomain} does not publish TRANSFER_SERVER_SEP0024`,
    );
  }
  if (!signingKey || !StellarSdk.StrKey.isValidEd25519PublicKey(signingKey)) {
    throw new Error(
      `Anchor ${cleanDomain} has a missing or invalid SIGNING_KEY`,
    );
  }

  const rawPassphrase =
    typeof toml.NETWORK_PASSPHRASE === "string"
      ? toml.NETWORK_PASSPHRASE.trim()
      : "";
  const isTestnet =
    rawPassphrase === StellarSdk.Networks.TESTNET ||
    (!rawPassphrase && cleanDomain.includes("test"));

  const config: ResolvedAnchorConfig = {
    domain: cleanDomain,
    webAuthEndpoint,
    transferServerSep24,
    signingKey,
    networkPassphrase: isTestnet
      ? StellarSdk.Networks.TESTNET
      : StellarSdk.Networks.PUBLIC,
    network: isTestnet ? "testnet" : "mainnet",
    fetchedAt: Date.now(),
  };

  tomlCache.set(cleanDomain, config);
  return config;
}

/**
 * Loads Jumpa's optional client-domain signing keypair for SEP-10 `client_domain`
 * co-signing (required by institutional anchors like MoneyGram Access).
 */
export function getClientDomainKeypair(): StellarSdk.Keypair | null {
  const secret = environment.STELLAR_CLIENT_DOMAIN_SIGNING_KEY.trim();
  if (!secret) return null;
  try {
    return StellarSdk.Keypair.fromSecret(secret);
  } catch {
    return null;
  }
}

/**
 * Executes a full SEP-10 Web Authentication handshake:
 * 1. Resolves anchor's `stellar.toml` (SEP-1).
 * 2. Requests a challenge transaction from `WEB_AUTH_ENDPOINT`.
 * 3. Verifies the challenge signature, sequence number, and time bounds via `StellarSdk.Utils.readChallengeTx`.
 * 4. Signs the challenge with the user's Stellar keypair (and optionally Jumpa's `client_domain` keypair).
 * 5. Exchanges the signed XDR for a SEP-10 JWT bearer token.
 */
export async function authenticateSep10(params: {
  domain: string;
  userKeypair: StellarSdk.Keypair;
  useClientDomain?: boolean;
}): Promise<Sep10AuthResult> {
  const anchorConfig = await resolveAnchorConfig(params.domain);
  const account = params.userKeypair.publicKey();
  const clientDomainKeypair = params.useClientDomain
    ? getClientDomainKeypair()
    : null;

  const challengeUrl = new URL(anchorConfig.webAuthEndpoint);
  challengeUrl.searchParams.set("account", account);
  if (params.useClientDomain && environment.STELLAR_CLIENT_DOMAIN.trim()) {
    challengeUrl.searchParams.set(
      "client_domain",
      environment.STELLAR_CLIENT_DOMAIN.trim(),
    );
  }

  const challengeRes = await fetch(challengeUrl.toString(), {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
  });

  const challengeBody = (await challengeRes.json().catch(() => null)) as {
    transaction?: string;
    network_passphrase?: string;
    error?: string;
  } | null;

  if (!challengeRes.ok || !challengeBody?.transaction) {
    throw new Error(
      challengeBody?.error ||
        `SEP-10 challenge request failed (${challengeRes.status})`,
    );
  }

  const passphrase =
    challengeBody.network_passphrase || anchorConfig.networkPassphrase;
  const webAuthDomain = new URL(anchorConfig.webAuthEndpoint).hostname;

  // Validate challenge authenticity (anchor signature, seq=0, timebounds, manageData ops)
  const { tx, clientAccountID } = StellarSdk.WebAuth.readChallengeTx(
    challengeBody.transaction,
    anchorConfig.signingKey,
    passphrase,
    anchorConfig.domain,
    webAuthDomain,
  );

  if (clientAccountID !== account) {
    throw new Error("SEP-10 challenge account mismatch");
  }

  tx.sign(params.userKeypair);
  if (clientDomainKeypair) {
    tx.sign(clientDomainKeypair);
  }

  const tokenRes = await fetch(anchorConfig.webAuthEndpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ transaction: tx.toXDR() }),
    signal: AbortSignal.timeout(12_000),
  });

  const tokenBody = (await tokenRes.json().catch(() => null)) as {
    token?: string;
    error?: string;
  } | null;

  if (!tokenRes.ok || !tokenBody?.token) {
    throw new Error(
      tokenBody?.error || `SEP-10 token exchange failed (${tokenRes.status})`,
    );
  }

  return { token: tokenBody.token, anchorConfig };
}

/**
 * Verifies a SEP-24 / Anchor webhook Ed25519 signature (`X-Stellar-Signature` or `X-Anchor-Signature`).
 *
 * Supports:
 * 1. Standard Stellar Anchor Platform format: `t=<unix_seconds>, s=<base64_ed25519_sig>`
 *    where the signed payload is `${t}.${hostname}.${rawBody}` (or `${t}.${rawBody}`).
 *    Rejects timestamps older/newer than 5 minutes to defeat replay attacks.
 * 2. Raw base64 Ed25519 signature over `rawBody`.
 */
export function verifyAnchorWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string | null;
  signingKey: string;
  callbackHostname?: string;
  nowMs?: number;
  maxSkewSeconds?: number;
}): { valid: boolean; reason?: string } {
  const {
    rawBody,
    signatureHeader,
    signingKey,
    callbackHostname,
    nowMs = Date.now(),
    maxSkewSeconds = 300,
  } = params;

  if (!signatureHeader || !signatureHeader.trim()) {
    return { valid: false, reason: "Missing signature header" };
  }

  if (!StellarSdk.StrKey.isValidEd25519PublicKey(signingKey)) {
    return { valid: false, reason: "Invalid anchor signing key" };
  }

  const kp = StellarSdk.Keypair.fromPublicKey(signingKey);
  const header = signatureHeader.trim();

  // Format 1: "t=1700000000, s=base64sig"
  const tsMatch = header.match(/t=(\d+)/);
  const sigMatch = header.match(/s=([A-Za-z0-9+/=_-]+)/);
  if (tsMatch && sigMatch) {
    const timestampSec = Number(tsMatch[1]);
    const nowSec = Math.floor(nowMs / 1000);
    if (
      !Number.isFinite(timestampSec) ||
      Math.abs(nowSec - timestampSec) > maxSkewSeconds
    ) {
      return { valid: false, reason: "Signature timestamp outside 5-minute replay window" };
    }

    const sigBuf = Buffer.from(sigMatch[1], "base64");
    const candidates = callbackHostname
      ? [
          `${timestampSec}.${callbackHostname}.${rawBody}`,
          `${timestampSec}.${rawBody}`,
        ]
      : [`${timestampSec}.${rawBody}`];

    for (const payload of candidates) {
      try {
        if (kp.verify(Buffer.from(payload, "utf8"), sigBuf)) {
          return { valid: true };
        }
      } catch {
        // continue checking fallback format
      }
    }
    return { valid: false, reason: "Invalid Ed25519 signature" };
  }

  // Format 2: Raw base64 Ed25519 signature over rawBody
  try {
    const sigBuf = Buffer.from(header, "base64");
    if (kp.verify(Buffer.from(rawBody, "utf8"), sigBuf)) {
      return { valid: true };
    }
  } catch {
    // invalid base64 or signature length
  }

  return { valid: false, reason: "Invalid Ed25519 signature" };
}
