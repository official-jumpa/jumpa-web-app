import * as StellarSdk from "@stellar/stellar-sdk";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getExplorerTxUrl } from "@/lib/blockchain";
import {
  deriveStellarKeypairFromMnemonic,
  getHorizonServer,
  sponsoredSubmit,
} from "@/lib/chains/stellar";
import { decryptMnemonic } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { resolveStellarAsset } from "@/lib/dex/soroswap/client";
import { verifyWalletPin } from "@/lib/execution/verify-pin";
import { requireActiveUser } from "@/lib/functions/permissionFunctions";
import { logUserActivity } from "@/lib/functions/userFunctions";
import { findWalletForUser } from "@/lib/functions/walletFunctions";
import { formatOneLineError } from "@/lib/utils/api-best-practices";
import { formatZodError } from "@/lib/validations/validation-helper";
import { invalidateBalanceCache } from "@/lib/wallet-balances";
import { Transaction } from "@/models/Transaction";

const withdrawSubmitSchema = z.object({
  pin: z.string().regex(/^\d{4}$/, "PIN must be 4 digits"),
  sep24TransactionId: z.string().min(1),
  amount: z.string().optional(),
});

function buildStellarMemo(
  memoValue?: string | null,
  memoType?: string | null,
): StellarSdk.Memo | null {
  if (!memoValue) return null;
  switch ((memoType || "text").toLowerCase()) {
    case "id":
      return StellarSdk.Memo.id(memoValue);
    case "hash": {
      const hex =
        /^[0-9a-f]{64}$/i.test(memoValue)
          ? memoValue
          : Buffer.from(memoValue, "base64").toString("hex");
      return StellarSdk.Memo.hash(hex);
    }
    default:
      return StellarSdk.Memo.text(memoValue.slice(0, 28));
  }
}

/**
 * POST /api/v1/stellar/sep24/withdraw-submit
 *
 * Completes the user's on-chain leg of a SEP-24 withdrawal once the anchor
 * returns `pending_user_transfer_start` with `withdraw_anchor_account` and
 * `withdraw_memo`. Wraps the payment in a Jumpa Fee Bump (`sponsoredSubmit`)
 * so the user pays zero XLM gas.
 */
export async function POST(req: NextRequest) {
  try {
    const authResult = await requireActiveUser({
      rateLimit: { tier: "high", action: "sep24_withdraw_submit" },
    });
    if (!authResult.ok) return authResult.response;

    const body = await req.json().catch(() => ({}));
    const parsed = withdrawSubmitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(formatZodError(parsed.error), { status: 400 });
    }

    const { pin, sep24TransactionId, amount: overrideAmount } = parsed.data;
    const userId = authResult.userId;

    await connectDB();
    const record = await Transaction.findOne({
      userId,
      "rampDetails.sep24TransactionId": sep24TransactionId,
    });

    if (!record || record.type !== "OFFRAMP") {
      return NextResponse.json(
        { success: false, error: "SEP-24 withdrawal not found" },
        { status: 404 },
      );
    }

    if (record.txHash) {
      return NextResponse.json({
        success: true,
        data: {
          txHash: record.txHash,
          explorerUrl: record.explorerUrl,
          alreadySubmitted: true,
        },
      });
    }

    const destination = record.rampDetails?.withdrawAnchorAccount;
    if (!destination || !StellarSdk.StrKey.isValidEd25519PublicKey(destination)) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Anchor has not provided a Stellar withdrawal destination yet. Complete the anchor form first.",
        },
        { status: 409 },
      );
    }

    const wallet = await findWalletForUser(userId);
    if (!wallet) {
      return NextResponse.json(
        { success: false, error: "Wallet not found" },
        { status: 404 },
      );
    }

    const pinResult = await verifyWalletPin(wallet, pin, { userId });
    if (!pinResult.ok) {
      return NextResponse.json(
        { success: false, error: pinResult.error },
        { status: pinResult.status },
      );
    }

    let userKeypair: StellarSdk.Keypair;
    try {
      const phrase = decryptMnemonic(
        wallet.encryptedMnemonic,
        wallet.iv,
        wallet.salt,
        pin,
      );
      const derived = deriveStellarKeypairFromMnemonic(phrase);
      userKeypair = StellarSdk.Keypair.fromSecret(derived.secretKey);
    } catch {
      return NextResponse.json(
        { success: false, error: "Incorrect PIN" },
        { status: 401 },
      );
    }

    const network = record.network === "testnet" ? "testnet" : "mainnet";
    const passphrase =
      network === "mainnet"
        ? StellarSdk.Networks.PUBLIC
        : StellarSdk.Networks.TESTNET;
    const server = getHorizonServer(network);
    const sourceAccount = await server.loadAccount(userKeypair.publicKey());

    const tokenCode = record.token.toUpperCase();
    let asset: StellarSdk.Asset;
    if (tokenCode === "XLM" || tokenCode === "NATIVE") {
      asset = StellarSdk.Asset.native();
    } else {
      const resolved = resolveStellarAsset(tokenCode, network);
      if (resolved?.issuer) {
        asset = new StellarSdk.Asset(tokenCode, resolved.issuer);
      } else {
        // Fallback: find matching balance issuer on the user's Stellar account
        const matchingBal = sourceAccount.balances.find(
          (b: any) =>
            b.asset_type !== "native" &&
            b.asset_code?.toUpperCase() === tokenCode &&
            b.asset_issuer,
        ) as { asset_issuer?: string } | undefined;
        if (!matchingBal?.asset_issuer) {
          return NextResponse.json(
            {
              success: false,
              error: `No Stellar trustline/issuer found for ${tokenCode}`,
            },
            { status: 400 },
          );
        }
        asset = new StellarSdk.Asset(tokenCode, matchingBal.asset_issuer);
      }
    }

    const sendAmount = overrideAmount || record.amount;
    if (!sendAmount || Number(sendAmount) <= 0) {
      return NextResponse.json(
        { success: false, error: "Invalid withdrawal amount" },
        { status: 400 },
      );
    }

    const builder = new StellarSdk.TransactionBuilder(sourceAccount, {
      fee: StellarSdk.BASE_FEE,
      networkPassphrase: passphrase,
    }).addOperation(
      StellarSdk.Operation.payment({
        destination,
        asset,
        amount: Number(sendAmount).toFixed(7),
      }),
    );

    const memo = buildStellarMemo(
      record.rampDetails?.withdrawMemo,
      record.rampDetails?.withdrawMemoType,
    );
    if (memo) {
      builder.addMemo(memo);
    }

    const tx = builder.setTimeout(60).build();
    tx.sign(userKeypair);

    const submitted = await sponsoredSubmit(tx, network);
    const txHash =
      submitted.status === "confirmed"
        ? String(submitted.response?.hash || Buffer.from(tx.hash()).toString("hex"))
        : submitted.txHash;
    const explorerUrl = getExplorerTxUrl(
      "stellar",
      txHash,
      network === "testnet",
    );

    await Transaction.updateOne(
      { _id: record._id },
      {
        $set: {
          txHash,
          explorerUrl,
          toAddress: destination,
          memo: record.rampDetails?.withdrawMemo || null,
          "rampDetails.anchorStatus": "pending_stellar",
          updatedAt: new Date(),
        },
      },
    );

    invalidateBalanceCache(userId);

    logUserActivity({
      userId,
      action: "OFFRAMP_INITIATED",
      details: {
        provider: "sep24",
        sep24TransactionId,
        amount: sendAmount,
        token: tokenCode,
        txHash,
      },
      req,
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      data: {
        txHash,
        explorerUrl,
        sponsored: submitted.sponsored,
      },
    });
  } catch (err) {
    console.error(`[SEP24 Withdraw Submit] Error: ${formatOneLineError(err)}`);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : "Failed to submit Stellar withdrawal transaction",
      },
      { status: 500 },
    );
  }
}
