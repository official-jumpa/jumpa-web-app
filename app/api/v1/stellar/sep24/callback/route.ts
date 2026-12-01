import { type NextRequest, NextResponse } from "next/server";
import { getExplorerTxUrl } from "@/lib/blockchain";
import {
  mapSep24StatusToLedgerStatus,
  resolveAnchorConfig,
  type Sep24TransactionRecord,
  verifyAnchorWebhookSignature,
} from "@/lib/chains/stellar";
import { connectDB } from "@/lib/db";
import { createNotification } from "@/lib/functions/notificationFunctions";
import { checkRateLimit } from "@/lib/functions/rateLimitFunctions";
import { checkReferralSoon } from "@/lib/referrals/progress";
import { formatOneLineError } from "@/lib/utils/api-best-practices";
import { invalidateBalanceCache } from "@/lib/wallet-balances";
import { Transaction } from "@/models/Transaction";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/stellar/sep24/callback
 *
 * SEP-24 Anchor Webhook Handler (server-to-server; authenticated by the
 * anchor's Ed25519 signature rather than a user session cookie, and protected
 * by IP rate limiting + 5-minute replay window).
 */
export async function POST(req: NextRequest) {
  try {
    const clientIp =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip")?.trim() ||
      "unknown";
    const rate = await checkRateLimit({
      identifier: `ip:${clientIp}`,
      tier: "medium",
      action: "sep24_webhook",
    });
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many webhook requests" },
        {
          status: 429,
          headers: { "Retry-After": rate.resetInSeconds.toString() },
        },
      );
    }

    const rawBody = await req.text();
    let parsed: { transaction?: Partial<Sep24TransactionRecord> } & Partial<Sep24TransactionRecord>;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON payload" },
        { status: 400 },
      );
    }

    const payload = parsed.transaction ?? parsed;
    const sep24TxId = payload?.id?.trim();
    const anchorStatus = payload?.status?.trim();

    if (!sep24TxId || !anchorStatus) {
      return NextResponse.json(
        { success: false, error: "Missing transaction id or status" },
        { status: 400 },
      );
    }

    await connectDB();
    const record = await Transaction.findOne({
      "rampDetails.sep24TransactionId": sep24TxId,
    });

    if (!record) {
      return NextResponse.json(
        { success: false, error: "Unknown SEP-24 transaction" },
        { status: 404 },
      );
    }

    const anchorDomain = record.rampDetails?.anchorDomain;
    if (!anchorDomain) {
      return NextResponse.json(
        { success: false, error: "Missing anchor domain on transaction record" },
        { status: 400 },
      );
    }

    const anchorConfig = await resolveAnchorConfig(anchorDomain);
    const sigHeader =
      req.headers.get("x-stellar-signature") ||
      req.headers.get("x-anchor-signature");

    const sigCheck = verifyAnchorWebhookSignature({
      rawBody,
      signatureHeader: sigHeader,
      signingKey: anchorConfig.signingKey,
      callbackHostname: req.nextUrl.hostname,
    });

    if (!sigCheck.valid) {
      console.warn(
        `[SEP24 Callback] Rejected webhook for ${sep24TxId} from ${anchorDomain}: ${sigCheck.reason}`,
      );
      return NextResponse.json(
        { success: false, error: sigCheck.reason || "Invalid signature" },
        { status: 401 },
      );
    }

    const prevStatus = record.status;
    const nextLedgerStatus = mapSep24StatusToLedgerStatus(anchorStatus);
    const txHash = payload.stellar_transaction_id || record.txHash || undefined;
    const explorerUrl = txHash
      ? getExplorerTxUrl("stellar", txHash, anchorConfig.network === "testnet")
      : record.explorerUrl;

    const updateFields: Record<string, unknown> = {
      status: nextLedgerStatus,
      "rampDetails.anchorStatus": anchorStatus,
      "rampDetails.settlementStatus":
        nextLedgerStatus === "CONFIRMED"
          ? "COMPLETED"
          : nextLedgerStatus === "FAILED"
            ? "FAILED"
            : "PENDING",
      updatedAt: new Date(),
    };

    if (txHash) {
      updateFields.txHash = txHash;
      updateFields.explorerUrl = explorerUrl;
    }
    if (payload.withdraw_anchor_account) {
      updateFields["rampDetails.withdrawAnchorAccount"] =
        payload.withdraw_anchor_account;
    }
    if (payload.withdraw_memo) {
      updateFields["rampDetails.withdrawMemo"] = payload.withdraw_memo;
    }
    if (payload.withdraw_memo_type) {
      updateFields["rampDetails.withdrawMemoType"] = payload.withdraw_memo_type;
    }
    if (payload.more_info_url) {
      updateFields["rampDetails.moreInfoUrl"] = payload.more_info_url;
    }
    if (nextLedgerStatus === "CONFIRMED" && !record.executedAt) {
      updateFields.executedAt = new Date();
      updateFields["rampDetails.settledAt"] = new Date();
    }

    await Transaction.updateOne({ _id: record._id }, { $set: updateFields });

    if (nextLedgerStatus === "CONFIRMED" && prevStatus !== "CONFIRMED") {
      invalidateBalanceCache(record.userId);
      checkReferralSoon(record.userId);
      createNotification({
        userId: record.userId,
        tab: "transactions",
        type: record.type === "ONRAMP" ? "ONRAMP_COMPLETED" : "OFFRAMP_COMPLETED",
        title:
          record.type === "ONRAMP"
            ? "SEP-24 deposit completed"
            : "SEP-24 withdrawal completed",
        body: `Your ${record.token} SEP-24 ${record.type === "ONRAMP" ? "deposit" : "withdrawal"} via ${anchorDomain} has settled.`,
        metadata: {
          transactionId: record._id,
          sep24TransactionId: sep24TxId,
          txHash,
          explorerUrl,
        },
        link: "/transactions",
      }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      data: {
        transactionId: record._id,
        status: nextLedgerStatus,
        anchorStatus,
      },
    });
  } catch (err) {
    console.error(`[SEP24 Callback] Error: ${formatOneLineError(err)}`);
    return NextResponse.json(
      { success: false, error: "Webhook processing failed" },
      { status: 500 },
    );
  }
}
