/**
 * Shared error & logging primitives for gas abstraction / gas sponsorship failures.
 *
 * When a platform sponsor wallet lacks the native gas (SOL, ETH, XLM, TRX) needed to
 * pay transaction fees or account rent on a user's behalf, callers log an actionable
 * server-side diagnostic naming the chain, sponsor wallet, balances, and env var, and
 * surface a clear, reassuring message to the UI instead of raw RPC/simulation errors.
 */

export type GasSponsorChain =
  "solana" | "base" | "ethereum" | "stellar" | "tron";

const CHAIN_META: Record<
  GasSponsorChain,
  { label: string; nativeAsset: string; envVar: string }
> = {
  solana: {
    label: "Solana",
    nativeAsset: "SOL",
    envVar: "SPONSORED_FEE_SOLANA_KEY",
  },
  base: {
    label: "Base",
    nativeAsset: "Base ETH",
    envVar: "SPONSORED_FEE_EVM_KEY",
  },
  ethereum: {
    label: "Ethereum",
    nativeAsset: "ETH",
    envVar: "SPONSORED_FEE_EVM_KEY",
  },
  stellar: {
    label: "Stellar",
    nativeAsset: "XLM",
    envVar: "SPONSORED_FEE_STELLAR_KEY",
  },
  tron: {
    label: "Tron",
    nativeAsset: "TRX",
    envVar: "SPONSORED_FEE_TRON_KEY",
  },
};

export function gasAbstractionUnavailableMessage(
  chain: GasSponsorChain,
): string {
  const { label, nativeAsset } = CHAIN_META[chain];
  return `Gasless network fees on ${label} are temporarily unavailable. Nothing left your wallet. Please try again later or add a small amount of ${nativeAsset} to cover the network fee.`;
}

export function logGasSponsorInsufficientFunds(params: {
  chain: GasSponsorChain;
  sponsorAddress: string;
  available?: string;
  required?: string;
  context: string;
  detail?: string;
}): void {
  const { label, nativeAsset, envVar } = CHAIN_META[params.chain];
  const parts = [
    `[Gas Sponsor] INSUFFICIENT FUNDS on ${label}`,
    `Wallet: ${params.sponsorAddress}`,
    params.available ? `Available: ${params.available}` : null,
    params.required ? `Required: ~${params.required}` : null,
    `Context: ${params.context}`,
    params.detail ? `Detail: ${params.detail}` : null,
    `Action: Top up ${envVar} wallet with ${nativeAsset}.`,
  ].filter(Boolean);
  console.error(parts.join(" | "));
}

export function logGasSponsorNotConfigured(params: {
  chain: GasSponsorChain;
  context: string;
}): void {
  const { label, envVar } = CHAIN_META[params.chain];
  console.error(
    `[Gas Sponsor] NOT CONFIGURED on ${label} | Context: ${params.context} | Action: Set ${envVar}.`,
  );
}

export class GasSponsorshipUnavailableError extends Error {
  readonly code = "GAS_SPONSORSHIP_UNAVAILABLE" as const;
  readonly status = 503 as const;
  readonly chain: GasSponsorChain;
  readonly sponsorAddress?: string;
  readonly available?: string;
  readonly required?: string;
  readonly context?: string;

  constructor(params: {
    chain: GasSponsorChain;
    sponsorAddress?: string;
    available?: string;
    required?: string;
    context?: string;
    cause?: unknown;
  }) {
    super(gasAbstractionUnavailableMessage(params.chain), {
      cause: params.cause,
    });
    this.name = "GasSponsorshipUnavailableError";
    this.chain = params.chain;
    this.sponsorAddress = params.sponsorAddress;
    this.available = params.available;
    this.required = params.required;
    this.context = params.context;
  }
}

export function isGasSponsorshipUnavailableError(
  err: unknown,
): err is GasSponsorshipUnavailableError {
  return (
    err instanceof GasSponsorshipUnavailableError ||
    (typeof err === "object" &&
      err !== null &&
      (err as { code?: unknown }).code === "GAS_SPONSORSHIP_UNAVAILABLE")
  );
}
