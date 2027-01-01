import * as StellarSdk from "@stellar/stellar-sdk";
import { environment } from "@/lib/environment";
import { CONTRACT_ADDRESSES } from "@/lib/blockchain";
import { getHorizonServer, getSorobanRpcServer } from "./client";
import type { StellarDerivedKeys } from "./keypair";
import {
  GasSponsorshipUnavailableError,
  gasAbstractionUnavailableMessage,
  logGasSponsorInsufficientFunds,
} from "@/lib/chains/gas-sponsorship";

/**
 * Calculates spendable XLM on a Stellar account, accounting for base reserve,
 * subentries, CAP-33 sponsored reserves (`num_sponsoring` / `num_sponsored`),
 * and open DEX selling liabilities.
 */
export function getStellarAvailableXlm(account: any): number {
  const nativeBal = (account?.balances || []).find(
    (b: any) => b.asset_type === "native",
  );
  const totalXlm = nativeBal ? parseFloat(nativeBal.balance) : 0;
  const sellingLiabilities = nativeBal?.selling_liabilities
    ? parseFloat(nativeBal.selling_liabilities)
    : 0;
  const subentries = Number(account?.subentry_count || 0);
  const numSponsoring = Number(account?.num_sponsoring || 0);
  const numSponsored = Number(account?.num_sponsored || 0);
  const minReserve = Math.max(
    0,
    (2 + subentries + numSponsoring - numSponsored) * 0.5,
  );
  return Math.max(0, totalXlm - minReserve - sellingLiabilities);
}

/**
 * Verifies the Stellar gas sponsor wallet has enough spendable XLM to pay fees/reserves.
 * Logs a clear diagnostic error and throws `GasSponsorshipUnavailableError` when low.
 */
export async function assertStellarSponsorHasFunds(params: {
  server: StellarSdk.Horizon.Server;
  sponsorPubkey: string;
  requiredXlm: number;
  context: string;
}): Promise<any> {
  const { server, sponsorPubkey, requiredXlm, context } = params;
  let sponsorAccount: any;
  try {
    sponsorAccount = await server.loadAccount(sponsorPubkey);
  } catch (err: any) {
    if (err?.response?.status === 404 || err?.status === 404) {
      const available = "0.000000 XLM (account not funded on ledger)";
      const required = `${requiredXlm.toFixed(6)} XLM`;
      logGasSponsorInsufficientFunds({
        chain: "stellar",
        sponsorAddress: sponsorPubkey,
        available,
        required,
        context,
      });
      throw new GasSponsorshipUnavailableError({
        chain: "stellar",
        sponsorAddress: sponsorPubkey,
        available,
        required,
        context,
        cause: err,
      });
    }
    throw err;
  }

  const availableXlm = getStellarAvailableXlm(sponsorAccount);
  if (availableXlm < requiredXlm) {
    const available = `${availableXlm.toFixed(6)} XLM (spendable)`;
    const required = `${requiredXlm.toFixed(6)} XLM`;
    logGasSponsorInsufficientFunds({
      chain: "stellar",
      sponsorAddress: sponsorPubkey,
      available,
      required,
      context,
    });
    throw new GasSponsorshipUnavailableError({
      chain: "stellar",
      sponsorAddress: sponsorPubkey,
      available,
      required,
      context,
    });
  }

  return sponsorAccount;
}

export type StellarKeyInput = StellarSdk.Keypair | StellarDerivedKeys | string;

export function toKeypair(input: StellarKeyInput): StellarSdk.Keypair {
  if (typeof input === "string") {
    return StellarSdk.Keypair.fromSecret(input);
  }
  if ("secretKey" in input && typeof input.secretKey === "string") {
    return StellarSdk.Keypair.fromSecret(input.secretKey);
  }
  return input as StellarSdk.Keypair;
}

export function getSponsorKeypair(): StellarSdk.Keypair | null {
  const secret = environment.SPONSORED_FEE_STELLAR_KEY?.trim();
  if (!secret) return null;
  try {
    return StellarSdk.Keypair.fromSecret(secret);
  } catch (err) {
    console.error("[Stellar Sponsor] Invalid SPONSORED_FEE_STELLAR_KEY:", err);
    return null;
  }
}

/**
 * Returns the public key where platform fees should be collected on Stellar.
 * Defaults to the sponsor keypair's public key if FEE_WALLET_STELLAR is not specified.
 */
export function getStellarFeeCollectorPubkey(): string | null {
  const configured = environment.FEE_WALLET_STELLAR?.trim();
  if (configured) {
    try {
      if (StellarSdk.StrKey.isValidEd25519PublicKey(configured)) {
        return configured;
      }
    } catch (err) {
      console.error("[Stellar Sponsor] Invalid FEE_WALLET_STELLAR:", err);
    }
  }
  const sponsor = getSponsorKeypair();
  return sponsor ? sponsor.publicKey() : null;
}

/**
 * Returns the configured USD/token fee amount for gas abstraction (default 0.1).
 */
export function getStellarFeeAmount(): number {
  return environment.FEE_USD_AMOUNT_STELLAR ?? 0.1;
}

/** Maximum fee (in stroops) we're willing to sponsor per transaction — 1 XLM. */
const MAX_SPONSOR_FEE_STROOPS = 10_000_000;

/**
 * Wraps a signed Stellar transaction in a fee bump envelope so the sponsor
 * account pays the fee instead of the user.
 *
 * - If the sponsor key is not configured, returns the original transaction unchanged.
 * - If the inner fee exceeds MAX_SPONSOR_FEE_STROOPS (1 XLM), returns the original.
 * - Returns `{ tx, sponsored }` so callers can adjust UI labels accordingly.
 */
export function wrapWithFeeBump(
  signedTx: StellarSdk.Transaction,
  network: "mainnet" | "testnet" = "mainnet",
  options?: { minFeeStroops?: number },
): { tx: StellarSdk.FeeBumpTransaction | StellarSdk.Transaction; sponsored: boolean } {
  const sponsorKey = getSponsorKeypair();
  if (!sponsorKey) {
    console.warn("[Stellar Sponsor] SPONSORED_FEE_ wallet not set — user pays fee");
    return { tx: signedTx, sponsored: false };
  }

  // Don't sponsor unusually expensive transactions
  const innerFee = Number(signedTx.fee);
  if (innerFee > MAX_SPONSOR_FEE_STROOPS) {
    console.warn(`Inner fee ${innerFee} exceeds 1 XLM cap — skipping sponsorship`);
    return { tx: signedTx, sponsored: false };
  }

  const passphrase =
    network === "mainnet"
      ? StellarSdk.Networks.PUBLIC
      : StellarSdk.Networks.TESTNET;

  try {
    // Fee bump fee must be >= inner fee. Use requested floor (or 2× base fee) or inner fee, whichever is larger.
    const minFee = options?.minFeeStroops ?? (Number(StellarSdk.BASE_FEE) || 100) * 2;
    const bumpFee = Math.max(innerFee, minFee).toString();

    const feeBumpTx = StellarSdk.TransactionBuilder.buildFeeBumpTransaction(
      sponsorKey,
      bumpFee,
      signedTx,
      passphrase,
    );
    feeBumpTx.sign(sponsorKey);

    return { tx: feeBumpTx, sponsored: true };
  } catch (err) {
    console.warn("Fee bump wrapping failed — falling back to user-paid fee:", err);
    return { tx: signedTx, sponsored: false };
  }
}

/** Fee multiplier for offramp transactions — 1000 stroops (~$0.0001). Prevents
 *  surge-pricing queuing on a busy network. Stellar does NOT refund excess fees. */
const OFFRAMP_FEE_MULTIPLIER = 10;

/** Horizon lookups after a submit whose answer was lost. */
const LANDED_CHECKS = 3;
const LANDED_CHECK_GAP_MS = 2_500;
const LANDED_CHECK_TIMEOUT_MS = 4_000;

/** The parts of a Horizon submit error that say whether the network answered. */
type SubmitError = {
  isAxiosError?: boolean;
  status?: number;
  response?: {
    status?: number;
    data?: { extras?: { result_codes?: unknown } };
  };
};

/** True when a submit error leaves it unknown whether the tx reached the ledger. */
function mayHaveLanded(err: SubmitError | undefined): boolean {
  const status = err?.response?.status ?? err?.status;
  if (typeof status === "number") {
    // Result codes mean the network answered: rejected, or applied and failed
    if (err?.response?.data?.extras?.result_codes) return false;
    return status === 408 || status >= 500;
  }
  // No HTTP answer (dropped connection or timeout): the request may still have reached Horizon
  return err?.isAxiosError === true;
}

/** The tx's Horizon record if it shows up within a few checks, else null. */
async function findLandedTx(
  server: StellarSdk.Horizon.Server,
  hash: string,
): Promise<StellarSdk.Horizon.ServerApi.TransactionRecord | null> {
  for (let check = 0; check < LANDED_CHECKS; check++) {
    if (check > 0) {
      await new Promise((resolve) => setTimeout(resolve, LANDED_CHECK_GAP_MS));
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        server.transactions().transaction(hash).call(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("Horizon lookup timed out")),
            LANDED_CHECK_TIMEOUT_MS,
          );
        }),
      ]);
    } catch {
      // 404 until Horizon ingests it, or Horizon is still unreachable
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

const SOROBAN_OP_TYPES = new Set([
  "invokeHostFunction",
  "extendFootprintTtl",
  "restoreFootprint",
]);

function isSorobanTransaction(tx: StellarSdk.Transaction): boolean {
  return tx.operations.some((op) => SOROBAN_OP_TYPES.has(op.type));
}

/**
 * Submits a Soroban transaction (or fee-bumped Soroban transaction) via Soroban RPC
 * (`sendTransaction` + polling `getTransaction`), avoiding Horizon's synchronous 502s.
 */
async function submitViaSorobanRpc(
  tx: StellarSdk.FeeBumpTransaction | StellarSdk.Transaction,
  innerTx: StellarSdk.Transaction,
  network: "mainnet" | "testnet",
  sponsored: boolean,
  asyncMode?: boolean,
): Promise<
  | { status: "confirmed"; response: any; sponsored: boolean }
  | { status: "pending"; txHash: string; sponsored: boolean }
> {
  const rpc = getSorobanRpcServer(network);
  const sendRes = await rpc.sendTransaction(tx);

  if (sendRes.status === "ERROR") {
    const errCode =
      (sendRes as any).errorResult?.result?.()?.switch?.()?.name ||
      JSON.stringify(sendRes.errorResult || sendRes);
    throw new Error(`Soroban transaction rejected: ${errCode}`);
  }

  if (sendRes.status === "TRY_AGAIN_LATER") {
    throw new Error(
      "The Stellar network is busy right now. Please try again in a moment.",
    );
  }

  const outerHash = sendRes.hash;
  const innerHash = Buffer.from(innerTx.hash()).toString("hex");
  const hashesToPoll =
    innerHash && innerHash !== outerHash ? [outerHash, innerHash] : [outerHash];

  if (asyncMode) {
    console.log(
      `[Stellar Sponsor] Soroban RPC async broadcast accepted tx ${innerHash} (outer ${outerHash}): ${sendRes.status}`,
    );
    return { status: "pending", txHash: innerHash, sponsored };
  }

  const { GetTransactionStatus } = StellarSdk.rpc.Api;
  const maxTime = Number(innerTx.timeBounds?.maxTime ?? 0);
  const pollDeadline = Date.now() + 30_000;

  while (Date.now() < pollDeadline) {
    await new Promise((r) => setTimeout(r, 1_500));

    const results = await Promise.all(
      hashesToPoll.map(async (h) => {
        try {
          return { hash: h, res: await rpc.getTransaction(h) };
        } catch (pollErr: any) {
          console.warn(
            `[Stellar Sponsor] Soroban RPC getTransaction(${h}) error:`,
            pollErr?.message || pollErr,
          );
          return null;
        }
      }),
    );

    let latestCloseTime = 0;
    for (const entry of results) {
      if (!entry) continue;
      const { hash: matchedHash, res: txRes } = entry;

      if (txRes.status === GetTransactionStatus.SUCCESS) {
        return {
          status: "confirmed",
          response: { hash: matchedHash, ledger: txRes.ledger, successful: true },
          sponsored,
        };
      }

      if (txRes.status === GetTransactionStatus.FAILED) {
        throw new Error("Transaction failed on the Stellar Soroban network");
      }

      const closeTime = Number(txRes.latestLedgerCloseTime || 0);
      if (closeTime > latestCloseTime) latestCloseTime = closeTime;
    }

    if (maxTime > 0 && latestCloseTime > maxTime) {
      throw new Error(
        "Transaction expired before reaching the Stellar ledger. Please try again.",
      );
    }
  }

  // Final fallback: check Horizon by innerHash in case Soroban RPC lagged behind
  const horizonLanded = await findLandedTx(getHorizonServer(network), innerHash);
  if (horizonLanded?.successful === true) {
    return { status: "confirmed", response: horizonLanded, sponsored };
  }
  if (horizonLanded) {
    throw new Error("Transaction failed on the Stellar network");
  }

  console.warn(
    `[Stellar Sponsor] Soroban RPC tx ${innerHash} (outer ${outerHash}) still pending after polling window.`,
  );
  return { status: "pending", txHash: innerHash, sponsored };
}

/**
 * Convenience: wraps a signed tx in a fee bump, then submits to Soroban RPC (for Soroban
 * contract transactions) or Horizon (for classic transactions).
 * Returns the submission response plus whether the fee was sponsored.
 *
 * When a Horizon submit errors without a verdict (5xx, 408, dropped connection or timeout),
 * the tx may still have landed, so Horizon is checked by the signed tx's hash: a landed tx returns
 * "confirmed", a failed one throws, and one not seen yet returns { status: "pending", txHash }.
 */
export async function sponsoredSubmit(
  signedTx: StellarSdk.Transaction,
  network: "mainnet" | "testnet" = "mainnet",
  options?: { async?: boolean },
): Promise<
  | { status: "confirmed"; response: any; sponsored: boolean }
  | { status: "pending"; txHash: string; sponsored: boolean }
> {
  // Wrap in a fee bump with a higher outer fee floor to avoid surge-pricing delays
  // without mutating the signed inner transaction.
  const minFeeStroops = Math.max(
    (Number(StellarSdk.BASE_FEE) || 100) * OFFRAMP_FEE_MULTIPLIER,
    1000,
  );
  const { tx, sponsored } = wrapWithFeeBump(signedTx, network, { minFeeStroops });

  // Soroban transactions (e.g. Soroswap swaps) should go through Soroban RPC directly
  // to avoid Horizon's synchronous 502 Bad Gateway on heavy fee-bumped contract envelopes.
  if (isSorobanTransaction(signedTx)) {
    return submitViaSorobanRpc(tx, signedTx, network, sponsored, options?.async);
  }

  const server = getHorizonServer(network);
  // The user-signed tx's hash: Horizon finds it by this even when another account's fee bump lands it.
  const hash = Buffer.from(signedTx.hash()).toString("hex");

  // Fast-path: submit asynchronously to Horizon mempool without waiting 7s for ledger inclusion
  if (options?.async) {
    try {
      const asyncRes = await (server as any).submitAsyncTransaction(tx);
      console.log(`[Stellar Sponsor] Async broadcast accepted tx ${hash}:`, asyncRes?.tx_status || "PENDING");
      return { status: "pending", txHash: hash, sponsored };
    } catch (asyncErr: any) {
      console.warn(`[Stellar Sponsor] Async submission fallback on tx ${hash}:`, asyncErr?.message || asyncErr);
      // If async endpoint is unsupported by provider, fall through to synchronous submit
    }
  }

  try {
    const response = await server.submitTransaction(tx);
    return { status: "confirmed", response, sponsored };
  } catch (err: any) {
    if (!mayHaveLanded(err)) throw err;

    const reason = err?.message || String(err);

    const landed = await findLandedTx(server, hash);
    if (landed?.successful === true) {
      console.warn(
        `[Stellar Sponsor] Submit of tx ${hash} errored (${reason}) but it landed on-chain.`,
      );
      return { status: "confirmed", response: landed, sponsored };
    }
    if (landed) {
      console.warn(
        `[Stellar Sponsor] Submit of tx ${hash} errored (${reason}); it landed and failed on-chain.`,
      );
      throw new Error("Transaction failed on the Stellar network");
    }

    console.warn(
      `[Stellar Sponsor] Submit of tx ${hash} errored (${reason}) and it isn't on-chain yet. Returning PENDING — transaction may still land.`,
    );
    return { status: "pending", txHash: hash, sponsored };
  }
}



export interface ActivationResult {
  success: boolean;
  alreadyActive: boolean;
  txHash: string | null;
  error?: string;
}

export interface TrustlineResult {
  success: boolean;
  alreadyTrustlined: boolean;
  txHash: string | null;
  error?: string;
}

/**
 * Activates a Stellar account using the sponsored fee key by submitting createAccount.
 * Defaults to 1.6 XLM starting balance (1.0 XLM base reserve + 0.5 XLM USDC reserve + 0.1 XLM fee buffer).
 */
export async function activateStellarAccount(
  destinationAddress: string,
  startingBalance = "1.6",
  network: "mainnet" | "testnet" = "mainnet",
): Promise<ActivationResult> {
  console.log("activation paused for new accounts");
  return {
    success: false,
    alreadyActive: false,
    txHash: null,
    error: "Stellar account activation is paused for new accounts. Please try again later.",
  };
  // const sponsorKey = getSponsorKeypair();
  // if (!sponsorKey) {
  //   return {
  //     success: false,
  //     alreadyActive: false,
  //     txHash: null,
  //     error: "SPONSORED_FEE_STELLAR_KEY not configured or invalid",
  //   };
  // }

  // const server = getHorizonServer(network);

  // try {
  //   // 1. Check if destination account already exists on ledger
  //   try {
  //     await server.loadAccount(destinationAddress);
  //     return { success: true, alreadyActive: true, txHash: null };
  //   } catch (loadErr: any) {
  //     if (loadErr?.response?.status !== 404 && loadErr?.status !== 404) {
  //       throw loadErr;
  //     }
  //     // Account does not exist yet (404) -> proceed to create
  //   }

  //   // 2. Load sponsor account sequence
  //   const sponsorAccount = await server.loadAccount(sponsorKey.publicKey());

  //   const passphrase =
  //     network === "mainnet"
  //       ? StellarSdk.Networks.PUBLIC
  //       : StellarSdk.Networks.TESTNET;

  //   const baseFeeNum = Number(StellarSdk.BASE_FEE) || 100;

  //   // 3. Build createAccount operation
  //   const tx = new StellarSdk.TransactionBuilder(sponsorAccount, {
  //     fee: (baseFeeNum * 2).toString(), // 200 stroops for fast execution
  //     networkPassphrase: passphrase,
  //   })
  //     .addOperation(
  //       StellarSdk.Operation.createAccount({
  //         destination: destinationAddress,
  //         startingBalance,
  //       }),
  //     )
  //     .setTimeout(60)
  //     .build();

  //   tx.sign(sponsorKey);

  //   const res = await server.submitTransaction(tx);
  //   return {
  //     success: true,
  //     alreadyActive: false,
  //     txHash: res.hash,
  //   };
  // } catch (err: any) {
  //   const detail =
  //     err?.response?.data?.extras?.result_codes || err?.message || String(err);
  //   console.error(`[Stellar Sponsor] Failed to activate ${destinationAddress}:`, detail);
  //   return {
  //     success: false,
  //     alreadyActive: false,
  //     txHash: null,
  //     error: typeof detail === "object" ? JSON.stringify(detail) : String(detail),
  //   };
  // }
}

export interface EnsureStellarAccountResult {
  ok: boolean;
  alreadyActive?: boolean;
  txHash?: string | null;
  rateLimited?: boolean;
  retryAfter?: number;
  status?: number;
  error?: string;
}

export interface EnsureStellarAccountOptions {
  /** Optional server-side quota guard (e.g. `consumeStellarActivationQuota`), called only when activation is needed. */
  checkQuota?: () => Promise<{
    allowed: boolean;
    remaining: number;
    resetInSeconds: number;
    limit?: number;
  }>;
}

/**
 * Ensures a Stellar account is both activated and has the Circle USDC trustline
 * using CAP-33 Sponsored Reserves (`beginSponsoringFutureReserves` / `endSponsoringFutureReserves`).
 *
 * - Creates new accounts with 0 XLM starting balance + USDC trustline in a single atomic transaction
 *   (locks 1.5 XLM reserve on the sponsor without transferring XLM to the user).
 * - When `options.checkQuota` is provided, consumes a slot only when on-chain sponsorship is actually needed.
 */
export async function ensureStellarAccountActiveAndTrustlined(
  userKey: StellarKeyInput,
  network: "mainnet" | "testnet" = "mainnet",
  options?: EnsureStellarAccountOptions,
): Promise<EnsureStellarAccountResult> {
  try {
    const userKeypair = toKeypair(userKey);
    const server = getHorizonServer(network);
    const sponsorKey = getSponsorKeypair();
    if (!sponsorKey) {
      return { ok: false, error: "SPONSORED_FEE_STELLAR_KEY not configured or invalid" };
    }

    const userAddress = userKeypair.publicKey();
    const usdcIssuer =
      network === "mainnet"
        ? CONTRACT_ADDRESSES.stellar.mainnet.USDC
        : CONTRACT_ADDRESSES.stellar.testnet.USDC;

    console.log(
      `[Stellar] Checking activation status for ${userAddress} (${network})`,
    );

    let accountExists = false;
    let hasTrustline = false;

    try {
      const acc = await server.loadAccount(userAddress);
      accountExists = true;
      hasTrustline = (acc.balances || []).some(
        (b: any) => b.asset_code === "USDC" && b.asset_issuer === usdcIssuer,
      );
    } catch (loadErr: any) {
      if (loadErr?.response?.status !== 404 && loadErr?.status !== 404) {
        throw loadErr;
      }
    }

    if (accountExists && hasTrustline) {
      console.log(
        `[Stellar] ${userAddress} is already active with USDC trustline — skipping sponsorship`,
      );
      return { ok: true, alreadyActive: true, txHash: null };
    }

    // Only consume an hourly activation slot when on-chain sponsorship is actually needed.
    let quotaLabel = "unbounded";
    if (options?.checkQuota) {
      const quota = await options.checkQuota();
      const cap = quota.limit ?? 40;
      if (!quota.allowed) {
        console.warn(
          `[Stellar] Hourly activation limit (${cap}/hr) reached for ${userAddress}. Retry in ${quota.resetInSeconds}s.`,
        );
        return {
          ok: false,
          rateLimited: true,
          retryAfter: quota.resetInSeconds,
          error:
            "Stellar activation is temporarily at capacity. Please try again in a few minutes.",
        };
      }
      quotaLabel = `${quota.remaining}/${cap}`;
    }

    console.log(
      `[Stellar] Triggering sponsored activation for ${userAddress} (newAccount=${!accountExists}, addUsdcTrustline=${!hasTrustline}, quotaRemaining=${quotaLabel})`,
    );

    const passphrase =
      network === "mainnet"
        ? StellarSdk.Networks.PUBLIC
        : StellarSdk.Networks.TESTNET;

    const sponsorAccount = await server.loadAccount(sponsorKey.publicKey());
    const requiredXlm =
      (!accountExists ? 1.0 : 0) + (!hasTrustline ? 0.5 : 0) + 0.0001;
    const availableXlm = getStellarAvailableXlm(sponsorAccount);
    if (availableXlm < requiredXlm) {
      logGasSponsorInsufficientFunds({
        chain: "stellar",
        sponsorAddress: sponsorKey.publicKey(),
        available: `${availableXlm.toFixed(6)} XLM (spendable)`,
        required: `${requiredXlm.toFixed(6)} XLM`,
        context: `ensureStellarAccountActiveAndTrustlined (newAccount=${!accountExists}, addTrustline=${!hasTrustline})`,
      });
      return {
        ok: false,
        status: 503,
        error: gasAbstractionUnavailableMessage("stellar"),
      };
    }

    const usdcAsset = new StellarSdk.Asset("USDC", usdcIssuer);

    // Single atomic CAP-33 sponsored-reserve sandwich:
    // Sponsor covers the 1.0 XLM account reserve (if new) + 0.5 XLM USDC trustline reserve (if missing)
    // and pays the tx fee, while transferring 0 XLM to the user.
    const builder = new StellarSdk.TransactionBuilder(sponsorAccount, {
      fee: "400",
      networkPassphrase: passphrase,
    }).addOperation(
      StellarSdk.Operation.beginSponsoringFutureReserves({
        sponsoredId: userAddress,
      }),
    );

    if (!accountExists) {
      builder.addOperation(
        StellarSdk.Operation.createAccount({
          destination: userAddress,
          startingBalance: "0",
        }),
      );
    }

    if (!hasTrustline) {
      builder.addOperation(
        StellarSdk.Operation.changeTrust({
          asset: usdcAsset,
          source: userAddress,
        }),
      );
    }

    builder.addOperation(
      StellarSdk.Operation.endSponsoringFutureReserves({
        source: userAddress,
      }),
    );

    const tx = builder.setTimeout(60).build();
    tx.sign(sponsorKey, userKeypair);
    const res = await server.submitTransaction(tx);

    console.log(
      `[Stellar] Sponsored activation+trustline for ${userAddress} (new=${!accountExists}, trustline=${!hasTrustline}). TxHash: ${res.hash}`,
    );

    return { ok: true, alreadyActive: false, txHash: res.hash };
  } catch (err: any) {
    const resultCodes = err?.response?.data?.extras?.result_codes;
    const detail = resultCodes || err?.message || String(err);
    const isSponsorLow =
      resultCodes?.transaction === "tx_insufficient_balance" ||
      (Array.isArray(resultCodes?.operations) &&
        (resultCodes.operations.includes("op_low_reserve") ||
          resultCodes.operations.includes("op_underfunded")));
    if (isSponsorLow) {
      const sponsorPubkey = getSponsorKeypair()?.publicKey() || "unknown";
      logGasSponsorInsufficientFunds({
        chain: "stellar",
        sponsorAddress: sponsorPubkey,
        context: "ensureStellarAccountActiveAndTrustlined",
        detail: typeof detail === "object" ? JSON.stringify(detail) : String(detail),
      });
      return {
        ok: false,
        status: 503,
        error: gasAbstractionUnavailableMessage("stellar"),
      };
    }
    console.error(`[Stellar Sponsor] Error ensuring active + trustlined account:`, detail);
    return {
      ok: false,
      error: typeof detail === "object" ? JSON.stringify(detail) : String(detail),
    };
  }
}

/**
 * Establishes Circle USDC trustline on an existing activated Stellar account.
 * Signed by the user's keypair.
 */
export async function establishUsdcTrustline(
  userKey: StellarKeyInput,
  network: "mainnet" | "testnet" = "mainnet",
): Promise<TrustlineResult> {
  const userKeypair = toKeypair(userKey);
  const server = getHorizonServer(network);
  const usdcIssuer =
    network === "mainnet"
      ? CONTRACT_ADDRESSES.stellar.mainnet.USDC
      : CONTRACT_ADDRESSES.stellar.testnet.USDC;

  const usdcAsset = new StellarSdk.Asset("USDC", usdcIssuer);

  try {
    const account = await server.loadAccount(userKeypair.publicKey());
    const hasTrustline = (account.balances || []).some(
      (b: any) =>
        b.asset_code === "USDC" &&
        b.asset_issuer === usdcIssuer,
    );

    if (hasTrustline) {
      return { success: true, alreadyTrustlined: true, txHash: null };
    }

    const passphrase =
      network === "mainnet"
        ? StellarSdk.Networks.PUBLIC
        : StellarSdk.Networks.TESTNET;

    const baseFee = (Number(StellarSdk.BASE_FEE) || 100).toString();

    const tx = new StellarSdk.TransactionBuilder(account, {
      fee: baseFee,
      networkPassphrase: passphrase,
    })
      .addOperation(
        StellarSdk.Operation.changeTrust({
          asset: usdcAsset,
        }),
      )
      .setTimeout(60)
      .build();

    tx.sign(userKeypair);

    // Wrap in fee bump so the sponsor pays the fee
    const { tx: finalTx } = wrapWithFeeBump(tx, network);
    const res = await server.submitTransaction(finalTx);
    return {
      success: true,
      alreadyTrustlined: false,
      txHash: res.hash,
    };
  } catch (err: any) {
    const detail =
      err?.response?.data?.extras?.result_codes || err?.message || String(err);
    console.error(
      `[Stellar Sponsor] Failed to establish USDC trustline on ${userKeypair.publicKey()}:`,
      detail,
    );
    return {
      success: false,
      alreadyTrustlined: false,
      txHash: null,
      error: typeof detail === "object" ? JSON.stringify(detail) : String(detail),
    };
  }
}

/**
 * End-to-end activation helper: Activates account and establishes Circle USDC trustline
 * in a single atomic CAP-33 sponsored-reserve transaction (0 XLM sent to user).
 */
export async function activateAndTrustlineWallet(
  userKey: StellarKeyInput,
  _startingBalance = "0",
  network: "mainnet" | "testnet" = "mainnet",
): Promise<{
  activated: boolean;
  trustlined: boolean;
  activationTx: string | null;
  trustlineTx: string | null;
  error?: string;
}> {
  const res = await ensureStellarAccountActiveAndTrustlined(userKey, network);

  if (!res.ok) {
    return {
      activated: false,
      trustlined: false,
      activationTx: null,
      trustlineTx: null,
      error: res.error,
    };
  }

  return {
    activated: true,
    trustlined: true,
    activationTx: res.txHash ?? null,
    trustlineTx: res.txHash ?? null,
  };
}

/**
 * Ensures a Stellar account has sufficient native XLM for Soroban contract invocation fees.
 * Only called after all pre-conditions (USDC balance, PIN, limits) have proven the transaction will succeed.
 * If native balance is below `minBalanceXlm` (default 2.0 XLM), tops the account up to `targetBalanceXlm` (default 2.5 XLM).
 */
export async function ensureSufficientStellarGas(
  destinationAddress: string,
  minBalanceXlm = 2.0,
  targetBalanceXlm = 2.5,
  network: "mainnet" | "testnet" = "mainnet",
): Promise<{ sponsored: boolean; balance: number; txHash?: string }> {
  const server = getHorizonServer(network);
  const sponsorKey = getSponsorKeypair();
  if (!sponsorKey) {
    console.warn("[Stellar] SPONSOR_KEY not configured — skipping gas abstraction");
    return { sponsored: false, balance: 0 };
  }

  try {
    let nativeBal = 0;
    let accountExists = true;

    try {
      const account = await server.loadAccount(destinationAddress);
      const nativeEntry = (account.balances || []).find((b: any) => b.asset_type === "native");
      nativeBal = nativeEntry ? parseFloat(nativeEntry.balance) : 0;
    } catch (loadErr: any) {
      if (loadErr?.response?.status === 404 || loadErr?.status === 404) {
        accountExists = false;
      } else {
        throw loadErr;
      }
    }

    if (accountExists && nativeBal >= minBalanceXlm) {
      return { sponsored: false, balance: nativeBal };
    }

    const sponsorAccount = await server.loadAccount(sponsorKey.publicKey());
    const topUpNeeded = !accountExists
      ? targetBalanceXlm
      : Math.max(0, targetBalanceXlm - nativeBal);
    const requiredXlm = topUpNeeded + 0.0001;
    const availableXlm = getStellarAvailableXlm(sponsorAccount);
    if (availableXlm < requiredXlm) {
      logGasSponsorInsufficientFunds({
        chain: "stellar",
        sponsorAddress: sponsorKey.publicKey(),
        available: `${availableXlm.toFixed(6)} XLM (spendable)`,
        required: `${requiredXlm.toFixed(6)} XLM`,
        context: `ensureSufficientStellarGas (topUpFor=${destinationAddress})`,
      });
      return { sponsored: false, balance: nativeBal };
    }

    const passphrase =
      network === "mainnet"
        ? StellarSdk.Networks.PUBLIC
        : StellarSdk.Networks.TESTNET;

    const builder = new StellarSdk.TransactionBuilder(sponsorAccount, {
      fee: (Number(StellarSdk.BASE_FEE) * 2).toString(),
      networkPassphrase: passphrase,
    });

    if (!accountExists) {
      builder.addOperation(
        StellarSdk.Operation.createAccount({
          destination: destinationAddress,
          startingBalance: targetBalanceXlm.toFixed(7),
        }),
      );
    } else {
      const topUpAmount = (targetBalanceXlm - nativeBal).toFixed(7);
      builder.addOperation(
        StellarSdk.Operation.payment({
          destination: destinationAddress,
          asset: StellarSdk.Asset.native(),
          amount: topUpAmount,
        }),
      );
    }

    const tx = builder.setTimeout(60).build();
    tx.sign(sponsorKey);
    const res = await server.submitTransaction(tx);
    console.log(
      `[Stellar] Successfully sponsored gas for ${destinationAddress} (new balance ~${targetBalanceXlm} XLM). TxHash: ${res.hash}`,
    );
    return { sponsored: true, balance: targetBalanceXlm, txHash: res.hash };
  } catch (err: any) {
    console.error("[Stellar] Error ensuring stellar gas:", err?.message || err);
    return { sponsored: false, balance: 0 };
  }
}

/**
 * Collects the gas abstraction fee in USDC from the user's account to the fee collector wallet.
 */
export async function collectStellarGasFeeUsdc(params: {
  userKeypair: StellarSdk.Keypair;
  amountUsdc: number;
  network?: "mainnet" | "testnet";
  /** Stellar memos hold at most 28 bytes. */
  memo?: string;
}): Promise<string | null> {
  const { userKeypair, amountUsdc, network = "mainnet", memo = "Jumpa: Gas Abstraction" } = params;
  const feeCollector = getStellarFeeCollectorPubkey();
  if (!feeCollector || amountUsdc <= 0) return null;

  try {
    const server = getHorizonServer(network);
    const account = await server.loadAccount(userKeypair.publicKey());
    const issuer =
      network === "mainnet"
        ? CONTRACT_ADDRESSES.stellar.mainnet.USDC
        : CONTRACT_ADDRESSES.stellar.testnet.USDC;
    const usdcAsset = new StellarSdk.Asset("USDC", issuer);

    const tx = new StellarSdk.TransactionBuilder(account, {
      fee: (Number(StellarSdk.BASE_FEE) * 2).toString(),
      networkPassphrase:
        network === "mainnet" ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET,
    })
      .addOperation(
        StellarSdk.Operation.payment({
          destination: feeCollector,
          asset: usdcAsset,
          amount: amountUsdc.toFixed(7),
        }),
      )
      .addMemo(StellarSdk.Memo.text(memo))
      .setTimeout(60)
      .build();

    tx.sign(userKeypair);
    const { tx: finalTx } = wrapWithFeeBump(tx, network);
    const res = await server.submitTransaction(finalTx);
    console.log(
      `[Stellar] Collected $${amountUsdc.toFixed(2)} USDC fee from ${userKeypair.publicKey()}. TxHash: ${res.hash}`,
    );
    return res.hash;
  } catch (err: any) {
    console.error("[Stellar] Failed to collect USDC gas fee:", err?.message || err);
    return null;
  }
}

/**
 * Disburses USDC yield/interest directly from the Jumpa Treasury (sponsor keypair)
 * to a user's Stellar wallet.
 */
export async function disburseStellarUsdcFromTreasury(params: {
  destination: string;
  amountUsdc: number;
  memo?: string;
  network?: "mainnet" | "testnet";
}): Promise<{ success: boolean; txHash?: string; error?: string }> {
  const { destination, amountUsdc, memo = "Jumpa: Yield", network = "mainnet" } = params;
  const sponsorKey = getSponsorKeypair();
  if (!sponsorKey) {
    console.warn("[Treasury Disbursal] Sponsor keypair (SPONSORED_FEE_STELLAR_KEY) not configured.");
    return { success: false, error: "Treasury keypair not configured" };
  }

  if (amountUsdc <= 0) {
    return { success: true };
  }

  try {
    const server = getHorizonServer(network);
    const treasuryAccount = await server.loadAccount(sponsorKey.publicKey());
    const issuer =
      network === "mainnet"
        ? CONTRACT_ADDRESSES.stellar.mainnet.USDC
        : CONTRACT_ADDRESSES.stellar.testnet.USDC;
    const usdcAsset = new StellarSdk.Asset("USDC", issuer);

    const tx = new StellarSdk.TransactionBuilder(treasuryAccount, {
      fee: (Number(StellarSdk.BASE_FEE) * 2).toString(),
      networkPassphrase:
        network === "mainnet" ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET,
    })
      .addOperation(
        StellarSdk.Operation.payment({
          destination,
          asset: usdcAsset,
          amount: amountUsdc.toFixed(7),
        }),
      )
      .addMemo(StellarSdk.Memo.text(memo.slice(0, 28)))
      .setTimeout(60)
      .build();

    tx.sign(sponsorKey);
    const res = await server.submitTransaction(tx);
    console.log(
      `[Treasury Disbursal] Paid $${amountUsdc.toFixed(7)} USDC yield to ${destination}. TxHash: ${res.hash}`,
    );
    return { success: true, txHash: res.hash };
  } catch (err: any) {
    console.error("[Treasury Disbursal] Failed to disburse USDC yield:", err?.message || err);
    return { success: false, error: err?.message || "Horizon transfer failed" };
  }
}

