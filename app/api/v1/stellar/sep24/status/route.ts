import { type NextRequest, NextResponse } from "next/server";
import { getExplorerTxUrl } from "@/lib/blockchain";
import {
  getSep24Transaction,
  mapSep24StatusToLedgerStatus,
  resolveAnchorConfig,
} from "@/lib/chains/stellar";
import { connectDB } from "@/lib/db";
import { createNotification } from "@/lib/functions/notificationFunctions";
import { requireActiveUser } from "@/lib/functions/permissionFunctions";
import { checkReferralSoon } from "@/lib/referrals/progress";
import { formatOneLineError } from "@/lib/utils/api-best-practices";
import { invalidateBalanceCache } from "@/lib/wallet-balances";
import { Transaction } from "@/models/Transaction";

/**
 * GET /api/v1/stellar/sep24/status?id=<sep24TransactionId>
 * Header: `x-sep10-token: <jwt>`
 *
 * Polls the SEP-24 anchor for live transaction status, updates the Jumpa
 * MongoDB Transaction record (including Stellar Expert link once settled),
 * and notifies the user upon completion.
 */
export async function GET(req: NextRequest) {
  try {
    const authResult = await requireActiveUser({
      rateLimit: { tier: "low", action: "sep24_status" },
    });
    if (!authResult.ok) return authResult.response;

    const sep24TxId = req.nextUrl.searchParams.get("id")?.trim();
    const sep10Token = req.headers.get("x-sep10-token")?.trim();

    if (!sep24TxId) {
      return NextResponse.json(
        { success: false, error: "Missing SEP-24 transaction id" },
        { status: 400 },
      );
    }

    await connectDB();
    const record = await Transaction.findOne({
      userId: authResult.userId,
      "rampDetails.sep24TransactionId": sep24TxId,
    });

    if (!record) {
      return NextResponse.json(
        { success: false, error: "SEP-24 transaction not found" },
        { status: 404 },
      );
    }

    const anchorDomain =
      record.rampDetails?.anchorDomain ||
      req.nextUrl.searchParams.get("anchor")?.trim();

    if (!anchorDomain || !sep10Token) {
      return NextResponse.json({
        success: true,
        data: {
          transactionId: record._id,
          sep24TransactionId: sep24TxId,
          status: record.status,
          anchorStatus: record.rampDetails?.anchorStatus || "incomplete",
          txHash: record.txHash || null,
          explorerUrl: record.explorerUrl || null,
          withdrawAnchorAccount: record.rampDetails?.withdrawAnchorAccount || null,
          withdrawMemo: record.rampDetails?.withdrawMemo || null,
          withdrawMemoType: record.rampDetails?.withdrawMemoType || null,
          moreInfoUrl: record.rampDetails?.moreInfoUrl || null,
        },
      });
    }

    const anchorConfig = await resolveAnchorConfig(anchorDomain);
    const live = await getSep24Transaction({
      transferServerSep24: anchorConfig.transferServerSep24,
      jwt: sep10Token,
      id: sep24TxId,
    });

    const prevStatus = record.status;
    const nextLedgerStatus = mapSep24StatusToLedgerStatus(live.status);
    const txHash = live.stellar_transaction_id || record.txHash || undefined;
    const explorerUrl = txHash
      ? getExplorerTxUrl("stellar", txHash, anchorConfig.network === "testnet")
      : record.explorerUrl;

    const updateFields: Record<string, unknown> = {
      status: nextLedgerStatus,
      "rampDetails.anchorStatus": live.status,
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
    if (live.amount_out && record.type === "ONRAMP") {
      updateFields.amount = live.amount_out;
    }
    if (live.withdraw_anchor_account) {
      updateFields["rampDetails.withdrawAnchorAccount"] =
        live.withdraw_anchor_account;
    }
    if (live.withdraw_memo) {
      updateFields["rampDetails.withdrawMemo"] = live.withdraw_memo;
    }
    if (live.withdraw_memo_type) {
      updateFields["rampDetails.withdrawMemoType"] = live.withdraw_memo_type;
    }
    if (live.more_info_url) {
      updateFields["rampDetails.moreInfoUrl"] = live.more_info_url;
    }
    if (nextLedgerStatus === "CONFIRMED" && !record.executedAt) {
      updateFields.executedAt = new Date();
      updateFields["rampDetails.settledAt"] = new Date();
    }

    await Transaction.updateOne({ _id: record._id }, { $set: updateFields });

    if (nextLedgerStatus === "CONFIRMED" && prevStatus !== "CONFIRMED") {
      invalidateBalanceCache(authResult.userId);
      checkReferralSoon(authResult.userId);
      createNotification({
        userId: authResult.userId,
        tab: "transactions",
        type: record.type === "ONRAMP" ? "ONRAMP_COMPLETED" : "OFFRAMP_COMPLETED",
        title:
          record.type === "ONRAMP"
            ? "SEP-24 deposit completed"
            : "SEP-24 withdrawal completed",
        body: `Your ${record.token} SEP-24 ${record.type === "ONRAMP" ? "deposit" : "withdrawal"} via ${anchorDomain} has settled on Stellar.`,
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
        sep24TransactionId: sep24TxId,
        status: nextLedgerStatus,
        anchorStatus: live.status,
        amountIn: live.amount_in || null,
        amountOut: live.amount_out || null,
        amountFee: live.amount_fee || null,
        txHash: txHash || null,
        explorerUrl: explorerUrl || null,
        withdrawAnchorAccount: live.withdraw_anchor_account || null,
        withdrawMemo: live.withdraw_memo || null,
        withdrawMemoType: live.withdraw_memo_type || null,
        moreInfoUrl: live.more_info_url || null,
        message: live.message || null,
      },
    });
  } catch (err) {
    console.error(`[SEP24 Status] Error: ${formatOneLineError(err)}`);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : "Unable to fetch SEP-24 transaction status",
      },
      { status: 424 },
    );
  }
}
