import { connectDB } from "@/lib/db";
import { queryAellaTransferStatus } from "@/lib/functions/aellaFunctions";
import { createNotification } from "@/lib/functions/notificationFunctions";
import { invalidateBalanceCache } from "@/lib/wallet-balances";
import { type INgnAccount, NgnAccount } from "@/models/NgnAccount";
import { systemAuditContext } from "@/lib/audit/request-context";
import { createTransactionRecord } from "@/lib/functions/transactionFunctions";
import { type ITransaction, Transaction } from "@/models/Transaction";

export class RefundError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 | 500 | 502,
  ) {
    super(message);
  }
}

/** Our record can still say CONFIRMED or PENDING when bank fails or reverses the payout later. */
const REFUNDABLE: ITransaction["status"][] = ["FAILED", "CONFIRMED", "PENDING"];
const FAILED_STATUSES = new Set(["failed", "reversed", "rejected", "declined"]);
const isFailedStatus = (status: unknown) =>
  FAILED_STATUSES.has(String(status ?? "").toLowerCase());

export const reversalReference = (reference: string) => `R-${reference}`;

/** Any receipt that means the money is already back: our refund, a transfer rollback, a reversal credited as a deposit. */
const refundKeys = (reference: string) => [
  `${reference}-refund`,
  `${reference}-rollback`,
  reversalReference(reference),
];

async function lookupAella(reference: string) {
  try {
    const res = await queryAellaTransferStatus(reference);
    return res ?? null;
  } catch (err: any) {
    const status = err?.status ?? err?.response?.status ?? 0;
    const msg = err?.data?.message || err?.message || "";
    const isNotFound =
      err?.isNotFound ||
      (status >= 400 && status < 500 && status !== 429) ||
      /not found/i.test(msg);

    if (isNotFound) return null;
    throw err;
  }
}

export type PayoutVerdict =
  | "failed"
  | "reversed"
  | "sent"
  | "pending"
  | "not_found";

const SENT_STATUSES = new Set(["success", "successful"]);

function extractStatus(record: any): string | null {
  if (!record) return null;
  const raw =
    record.status ??
    record.transactionStatus ??
    record.data?.status ??
    record.data?.transactionStatus;
  return raw ? String(raw).toLowerCase() : null;
}

/** Aella's answer for one payout. */
async function aellaVerdict(
  reference: string,
): Promise<{
  verdict: PayoutVerdict;
  status: string | null;
  providerTxId?: string;
  sessionId?: string;
}> {
  const original = await lookupAella(reference);
  const status = extractStatus(original);
  const ids = {
    providerTxId: original?.providerTxId,
    sessionId: original?.sessionId,
  };
  if (original && isFailedStatus(status)) {
    return { verdict: "failed", status, ...ids };
  }
  if (!original) return { verdict: "not_found", status: null };
  return {
    verdict: status && SENT_STATUSES.has(status) ? "sent" : "pending",
    status,
    ...ids,
  };
}

/**
 * Credits a failed naira withdrawal (amount + fee) back to its sender, exactly once, with a
 * receipt and one notification. A withdrawal we did not record as FAILED is refunded only once
 * Aella itself confirms the failure, so neither an operator nor a forged webhook can refund
 * a transfer that went through.
 */
export async function refundFailedNgnWithdrawal({
  transactionId,
  refundedBy,
  reason,
}: {
  transactionId: string;
  refundedBy: string;
  reason?: string;
}): Promise<{ refundAmount: number; newBalance: number }> {
  await connectDB();

  const tx = await Transaction.findById(transactionId).lean<ITransaction>();
  if (!tx) throw new RefundError("Transaction not found", 404);

  if (
    tx.chain !== "fiat" ||
    tx.type !== "WITHDRAW" ||
    !REFUNDABLE.includes(tx.status)
  ) {
    throw new RefundError("Only a naira withdrawal can be refunded", 400);
  }

  // Resolve reference with fallbacks (bankDetails.reference -> txHash)
  const reference = tx.bankDetails?.reference || tx.txHash;
  if (!reference)
    throw new RefundError("Transaction has no bank reference", 400);
  if (tx.refundedAt) throw new RefundError("Already refunded", 409);

  // Webhook refunds and transfer rollbacks predate `refundedAt`, so check their receipts too.
  const prior = await Transaction.exists({
    type: "DEPOSIT",
    txHash: { $in: refundKeys(reference) },
  });
  if (prior) throw new RefundError("Already refunded", 409);

  const refundAmount = Number(tx.amount || 0) + Number(tx.feePaid || 0);
  if (!(refundAmount > 0)) throw new RefundError("Nothing to refund", 400);

  const isInternal =
    /transfer to/i.test(tx.memo || "") ||
    /internal/i.test(tx.memo || "");

  if (isInternal) {
    throw new RefundError(
      "Internal transfers cannot be refunded as they are executed immediately and atomically",
      400,
    );
  }

  // If not already recorded as FAILED, verify with Aella first
  let verifiedProviderTxId: string | undefined;
  let verifiedSessionId: string | undefined;

  if (tx.status !== "FAILED") {
    let check: Awaited<ReturnType<typeof aellaVerdict>>;
    try {
      check = await aellaVerdict(reference);
    } catch (err) {
      console.error(
        `[NGN Refund] Aella lookup failed for ${reference}:`,
        err,
      );
      throw new RefundError(
        "Could not confirm the transfer with Aella. Try again shortly.",
        502,
      );
    }
    const failed = check.verdict === "failed" || check.verdict === "reversed";
    if (!failed) {
      throw new RefundError(
        "Aella does not show this transfer as failed or reversed",
        409,
      );
    }
    verifiedProviderTxId = check.providerTxId;
    verifiedSessionId = check.sessionId;
  }

  const account = await NgnAccount.findOne({
    userId: tx.userId,
    provider: "aella",
  }).lean<INgnAccount>();
  if (!account) throw new RefundError("User has no naira account", 404);

  // The claim is the lock: once `refundedAt` is set, no other caller can match it.
  const claimSet: Record<string, any> = {
    status: "FAILED",
    errorMessage:
      reason ||
      tx.errorMessage ||
      "The bank could not complete this transfer",
    refundedAt: new Date(),
    refundedBy,
  };
  if (verifiedProviderTxId && !tx.providerTxId) {
    claimSet.providerTxId = verifiedProviderTxId;
  }
  if (verifiedSessionId && !tx.bankVerification?.sessionId) {
    claimSet["bankVerification.provider"] = "aella";
    claimSet["bankVerification.sessionId"] = verifiedSessionId;
    claimSet["bankVerification.status"] = "FAILED";
    claimSet["bankVerification.lastCheckedAt"] = new Date();
  }

  const claimed = await Transaction.findOneAndUpdate(
    { _id: transactionId, status: { $in: REFUNDABLE }, refundedAt: null },
    { $set: claimSet },
  );
  if (!claimed) throw new RefundError("Already refunded", 409);

  const release = () =>
    Transaction.updateOne(
      { _id: transactionId },
      {
        $set: {
          status: tx.status,
          errorMessage: tx.errorMessage ?? null,
          refundedAt: null,
          refundedBy: null,
        },
      },
    );

  const recipient = tx.bankDetails?.accountName || "beneficiary";
  const bank = tx.bankDetails?.bankName || "Bank";
  const refundRef = `${reference}-refund`;
  const defaultBankName = account.bankName || "Aella MFB";

  // Receipt first, balance second: if either write fails the balance has not moved, so releasing is safe.
  let receiptId: string;
  try {
    const receipt = await createTransactionRecord(
      {
        userId: tx.userId,
        type: "DEPOSIT",
        status: "CONFIRMED",
        chain: "fiat",
        network: "mainnet",
        fromAddress: "NGN_BANK_TRANSFER",
        toAddress: account.accountNumber || defaultBankName,
        amount: refundAmount.toString(),
        feePaid: "0",
        token: "NGN",
        bankDetails: {
          bankName: defaultBankName,
          accountNumber: account.accountNumber ?? undefined,
          accountName: account.accountName ?? undefined,
          reference: refundRef,
        },
        memo: `Refund for failed transfer to ${recipient} (${bank})`,
        txHash: refundRef,
        executedAt: new Date(),
      },
      { audit: systemAuditContext("worker:ngn_refund") },
    );
    receiptId = receipt._id;
  } catch (err) {
    console.error(`[NGN Refund] Receipt failed for ${transactionId}:`, err);
    await release();
    throw new RefundError("Refund could not be credited", 500);
  }

  const credited = await NgnAccount.findOneAndUpdate(
    {
      userId: tx.userId,
      provider: "aella",
    },
    { $inc: { balance: refundAmount } },
    { returnDocument: "after" },
  ).catch((err) => {
    console.error(`[NGN Refund] Credit failed for ${transactionId}:`, err);
    return null;
  });
  if (!credited) {
    await Transaction.deleteOne({ _id: receiptId });
    await release();
    throw new RefundError("Refund could not be credited", 500);
  }

  invalidateBalanceCache(tx.userId);

  createNotification({
    userId: tx.userId,
    tab: "transactions",
    type: "SECURITY_ALERT",
    title: "Transfer Failed & Refunded",
    body: `Your transfer of ₦${Number(tx.amount).toLocaleString()} to ${recipient} could not be completed, so ₦${refundAmount.toLocaleString()} has been returned to your Naira balance.`,
    metadata: { reference, refundAmount, refundedBy },
    link: `/transactions?id=${receiptId.replace(/^tx_/i, "").toLowerCase()}`,
  }).catch(() => { });

  console.log(
    `[NGN Refund] ✅ Refunded ₦${refundAmount} to user ${tx.userId} for ${transactionId} (by ${refundedBy}).`,
  );

  return { refundAmount, newBalance: credited.balance };
}
