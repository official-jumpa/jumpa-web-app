/**
 * lib/execution/stellar-swap.ts
 *
 * Full on-chain Stellar swap pipeline: mnemonic decryption, keypair derivation,
 * transaction building (Soroswap REST → Horizon fallback), signing, submission,
 * and DB persistence. Both the AI chat confirm route and the standalone swap
 * execute route call this
 */

import * as StellarSdk from "@stellar/stellar-sdk";
import { decryptMnemonic } from "@/lib/crypto";
import {
  deriveStellarKeypairFromMnemonic,
  getHorizonServer,
  ensureStellarTrustline,
} from "@/lib/chains/stellar";
import {
  sponsoredSubmit,
  collectStellarGasFeeUsdc,
  getStellarFeeAmount,
} from "@/lib/chains/stellar/sponsor";
import { buildSwapTransaction } from "@/lib/dex";
import { resolveStellarAsset } from "@/lib/dex/soroswap/client";
import { getExplorerTxUrl } from "@/lib/blockchain";
import { connectDB } from "@/lib/db";
import { captureRequestAuditContext } from "@/lib/audit/request-context";
import { createTransactionRecord } from "@/lib/functions/transactionFunctions";
import { Wallet } from "@/models/Wallet";
import type { IWallet } from "@/models/Wallet";
import type { SwapQuote } from "@/lib/dex/types";
import {
  convertToUsd,
  assertDailyTransactionLimit,
  isLimitError,
} from "@/lib/functions/transactionLimitFunctions";

export interface SwapExecuteParams {
  wallet: IWallet;
  pin: string;
  /** The raw SwapQuote object returned by fetchSoroswapQuote / getSwapQuote. */
  rawQuote: SwapQuote;
  network: "testnet" | "mainnet";
  fromToken: string;
  toToken: string;
  fromAmount: string;
  toAmount: string;
  userId: string;
  /** Only set when called from the AI chat confirm route. */
  sessionId?: string;
  messageId?: string;
}

export type SwapExecuteResult =
  | { ok: true; txHash: string; explorerUrl: string; txStatus: "confirmed" | "pending" }
  | { ok: false; error: string; status: number };

/** Human-readable Horizon operation result code → user-facing message. */
function horizonErrorMessage(err: any): string {
  const resultCodes =
    err?.response?.data?.extras?.result_codes ||
    err?.message ||
    String(err);
  const s = JSON.stringify(resultCodes);

  if (s.includes("op_too_few_offers") || s.includes("few_offers")) {
    return "Swap failed: insufficient liquidity in the orderbook for this pair. Try a smaller amount.";
  }
  if (s.includes("op_underfunded") || s.includes("underfunded")) {
    return "Swap failed: insufficient XLM balance to cover the transaction fee.";
  }
  if (s.includes("op_no_trust") || s.includes("no_trust")) {
    return "Swap failed: your account does not have a trustline for this asset.";
  }
  if (typeof resultCodes === "string") return `Swap failed: ${resultCodes}`;
  return "Swap failed on the Stellar network. Please try again.";
}

/**
 * Execute a Stellar DEX swap end-to-end.
 *
 * 1. Decrypt the wallet mnemonic with the provided PIN.
 * 2. Derive the Stellar keypair.
 * 3. Build the transaction XDR via Soroswap REST → Horizon fallback.
 * 4. Sign and submit to Stellar Horizon.
 * 5. Persist a Transaction record in the DB.
 * 6. Touch wallet.lastUsedAt.
 */
export async function executeStellarSwap(
  params: SwapExecuteParams,
): Promise<SwapExecuteResult> {
  const {
    wallet,
    pin,
    rawQuote,
    network,
    fromToken,
    toToken,
    fromAmount,
    toAmount,
    userId,
    sessionId,
    messageId,
  } = params;

  // Enforce security daily transaction limit
  try {
    await assertDailyTransactionLimit({
      userId,
      amount: fromAmount,
      tokenOrCurrency: fromToken,
    });
  } catch (limitErr: any) {
    if (isLimitError(limitErr)) {
      return { ok: false, error: limitErr.message, status: 400 };
    }
    throw limitErr;
  }

  // Decrypt mnemonic
  let sourceKeypair: StellarSdk.Keypair;
  try {
    const phrase = decryptMnemonic(
      wallet.encryptedMnemonic,
      wallet.iv,
      wallet.salt,
      pin,
    );
    const stellarKeys = deriveStellarKeypairFromMnemonic(phrase);
    sourceKeypair = StellarSdk.Keypair.fromSecret(stellarKeys.secretKey);
  } catch {
    return {
      ok: false,
      error: "Incorrect PIN",
      status: 401,
    };
  }

  const fromAddress =
    sourceKeypair.publicKey() || wallet.addresses?.xlm || wallet.address;

  // Pre-flight balance verification
  try {
    const server = getHorizonServer(network);
    const account = await server.loadAccount(fromAddress);
    const fromTokenUpper = fromToken.toUpperCase();
    let balance = 0;

    if (fromTokenUpper === "XLM") {
      const nativeBal = account.balances.find((b) => b.asset_type === "native");
      const minReserve = (2 + (account.subentry_count || 0)) * 0.5;
      const totalXlm = nativeBal ? Number.parseFloat(nativeBal.balance) : 0;
      balance = Math.max(0, totalXlm - minReserve);
    } else {
      const expectedAsset = resolveStellarAsset(fromTokenUpper, network);
      const tokenBal =
        account.balances.find(
          (b: any) =>
            b.asset_code?.toUpperCase() === fromTokenUpper &&
            b.asset_issuer === expectedAsset.issuer,
        ) ||
        account.balances.find(
          (b: any) =>
            b.asset_code?.toUpperCase() === fromTokenUpper &&
            Number.parseFloat(b.balance) > 0,
        );
      balance = tokenBal ? Number.parseFloat(tokenBal.balance) : 0;
    }

    const needed = Number.parseFloat(fromAmount);
    if (Number.isFinite(needed) && needed > balance) {
      return {
        ok: false,
        error: `Insufficient ${fromTokenUpper} balance. You have ${balance.toFixed(4)} ${fromTokenUpper}, but tried to swap ${fromAmount} ${fromTokenUpper}.`,
        status: 400,
      };
    }
  } catch (balCheckErr: any) {
    if (balCheckErr?.response?.status === 404) {
      return {
        ok: false,
        error: "Your Stellar account is not activated yet. Fund it with at least 1 XLM first.",
        status: 400,
      };
    }
    console.warn("[executeSwap] Balance pre-check error (proceeding to build):", balCheckErr?.message);
  }

  // 2. Ensure trustline if destination token is non-native (e.g. USDC)
  try {
    const destAsset = resolveStellarAsset(toToken, network);
    if (!destAsset.isNative()) {
      await ensureStellarTrustline(sourceKeypair, destAsset, network);
    }
  } catch (tlErr) {
    console.warn("[executeSwap] Warning ensuring trustline:", tlErr);
  }

  // Build XDR
  let builtXdr = "";
  try {
    console.log(`[executeSwap] Building XDR for ${fromAmount} ${fromToken} → ${toToken} on Stellar ${network}`);
    const buildResult = await buildSwapTransaction({
      quote: rawQuote,
      fromAddress,
      network,
    });
    builtXdr = buildResult.xdr;
  } catch (buildErr: any) {
    return {
      ok: false,
      error: `Swap transaction build failed: ${buildErr?.message || "Internal error"}`,
      status: 400,
    };
  }

  // 3. Sign and submit
  let txHash = "";
  let explorerUrl = "";
  let horizonRes: any = null;
  let feeSponsored = false;
  let txStatus: "confirmed" | "pending" = "confirmed";
  try {
    const passphrase =
      network === "mainnet"
        ? StellarSdk.Networks.PUBLIC
        : StellarSdk.Networks.TESTNET;

    const tx = StellarSdk.TransactionBuilder.fromXDR(builtXdr, passphrase) as StellarSdk.Transaction;
    tx.sign(sourceKeypair);

    // sponsoredSubmit: bumps fee to 1000 stroops and submits (returns confirmed response or pending if Horizon timed out)
    const submitResult = await sponsoredSubmit(tx, network);
    feeSponsored = submitResult.sponsored;

    if (submitResult.status === "pending") {
      txHash = submitResult.txHash;
      txStatus = "pending";
      console.log(`[executeSwap] Tx ${txHash} broadcasted.`);
    } else {
      horizonRes = submitResult.response;
      txHash = horizonRes.hash;
      txStatus = "confirmed";
    }

    explorerUrl = getExplorerTxUrl("stellar", txHash, network === "testnet");
    console.log(`SUCCESS — txHash: ${txHash}${feeSponsored ? " (fee sponsored)" : ""}${txStatus === "pending" ? " [PENDING]" : ""}`);

    // Collect Jumpa platform sponsorship fee only after the swap is confirmed on-chain;
    // submitting a fee tx while the swap is PENDING reuses the same account sequence number
    // and invalidates the in-flight swap.
    if (txStatus === "confirmed") {
      try {
        if (fromToken.toUpperCase() === "USDC" || toToken.toUpperCase() === "USDC") {
          await collectStellarGasFeeUsdc({
            userKeypair: sourceKeypair,
            amountUsdc: getStellarFeeAmount(),
            network: network as "mainnet" | "testnet",
          });
        }
      } catch (feeErr) {
        console.warn("[executeStellarSwap] Platform fee collection note:", feeErr);
      }
    }
  } catch (signErr: any) {
    const errorMsg = horizonErrorMessage(signErr);
    console.error("[executeSwap] Horizon submission error:", signErr?.response?.data?.extras?.result_codes || signErr?.message);

    // Persist FAILED record
    await connectDB();
    const failAudit = await captureRequestAuditContext();
    createTransactionRecord(
      {
        userId,
        walletId: wallet._id,
        sessionId,
        messageId,
        type: "SWAP",
        status: "FAILED",
        chain: "stellar",
        network,
        fromAddress,
        toAddress: fromAddress,
        amount: fromAmount,
        token: fromToken,
        errorMessage: errorMsg,
        executedAt: new Date(),
      },
      { audit: failAudit },
    ).catch((e) => console.error("[executeSwap] Failed TX log error:", e));

    return { ok: false, error: errorMsg, status: 400 };
  }

  // 4. Persist record (CONFIRMED or PENDING if Horizon timed out)
  await connectDB();
  const audit = await captureRequestAuditContext();
  createTransactionRecord(
    {
      userId,
      walletId: wallet._id,
      sessionId,
      messageId,
      type: "SWAP",
      status: txStatus === "pending" ? "PENDING" : "CONFIRMED",
      chain: "stellar",
      network,
      fromAddress,
      toAddress: fromAddress,
      amount: fromAmount,
      amountInUsd: await convertToUsd(fromAmount, fromToken),
      token: fromToken,
      swapDetails: {
        fromToken,
        toToken,
        fromAmount,
        toAmount,
        protocol: rawQuote.protocol,
      },
      txHash,
      explorerUrl,
      feePaid: feeSponsored
        ? `$${getStellarFeeAmount().toFixed(2)} (Sponsored)`
        : horizonRes?.fee_charged
          ? `${(Number(horizonRes.fee_charged) / 10_000_000).toFixed(5)} XLM`
          : "0.00001 XLM",
      executedAt: new Date(),
    },
    { audit },
  ).catch((e) => console.error("[executeSwap] TX log error:", e));

  Wallet.updateOne(
    { _id: wallet._id },
    { $set: { lastUsedAt: new Date() } },
  ).catch(() => { });

  return { ok: true, txHash, explorerUrl, txStatus };
}
