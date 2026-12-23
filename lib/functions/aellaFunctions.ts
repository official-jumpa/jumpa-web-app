import crypto from "crypto";
import type { ClientSession } from "mongoose";
import { connectDB, mongoose } from "@/lib/db";
import { environment } from "@/lib/environment";
import { NgnAccount, type INgnAccount } from "@/models/NgnAccount";
import {
  captureRequestAuditContext,
  systemAuditContext,
} from "@/lib/audit/request-context";
import { createTransactionRecord } from "@/lib/functions/transactionFunctions";
import { Transaction } from "@/models/Transaction";
import {
  calculateNgnWithdrawalFee,
} from "@/lib/ngn-account";
import { invalidateBalanceCache } from "@/lib/wallet-balances";
import { logUserActivity } from "@/lib/functions/userFunctions";
import { createNotification } from "@/lib/functions/notificationFunctions";
import { generateId, generateTransactionReference } from "@/lib/schema-ids";
import { formatOneLineError } from "@/lib/utils/api-best-practices";
import { assertDailyTransactionLimit } from "@/lib/functions/transactionLimitFunctions";
import { findNigerianBank } from "@/lib/constants/nigerian-banks";

/**
 * Counts how many subsidized deposits (where fee was waived) the user has made today.
 * Today is evaluated from 00:00:00 UTC.
 */
export async function getDailySubsidizedDepositCount(userId: string): Promise<number> {
  await connectDB();

  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const count = await Transaction.countDocuments({
    userId,
    type: "DEPOSIT",
    status: "CONFIRMED",
    $or: [{ feePaid: "0" }, { feePaid: null }, { feePaid: { $exists: false } }],
    executedAt: { $gte: startOfDay },
  });

  return count;
}

/**
 * Atomically debits Naira from a user's active Aella account.
 */
export async function atomicDebitNgnBalance(params: {
  userId: string;
  amount: number;
  memo?: string;
  session?: ClientSession;
}): Promise<{ success: boolean; newBalance: number }> {
  await connectDB();

  const updatedAccount = await NgnAccount.findOneAndUpdate(
    {
      userId: params.userId,
      provider: "aella",
      status: "active",
      balance: { $gte: params.amount },
    },
    {
      $inc: { balance: -params.amount },
    },
    { returnDocument: "after", session: params.session },
  );

  if (!updatedAccount) {
    console.warn(`[Debit] Insufficient balance for user ${params.userId} attempting to debit ₦${params.amount}`);
    throw new Error("Insufficient NGN wallet balance");
  }

  invalidateBalanceCache(params.userId);

  console.log(`[Debit] ✅ Atomically debited ₦${params.amount} from ${params.userId}. Remaining: ₦${updatedAccount.balance}`);
  return { success: true, newBalance: updatedAccount.balance };
}

/**
 * Fields common to Aella transfer API responses (`POST /transfers`, `GET /transfers/:id`,
 * `GET /transfers/verify`) and webhooks (`transfer.*`, `inwards.*`).
 * See https://docs.aella.app/payout and https://docs.aella.app/webhooks
 */
export interface AellaTransferRecord {
  id?: string | null;
  sessionId?: string | null;
  status?: string;
  reference?: string | null;
  externalReference?: string | null;
  [key: string]: unknown;
}

/**
 * Extracts Aella's transfer UUID (`data.id`) and NIBSS session ID (`data.sessionId`).
 */
export function extractAellaIds(data?: AellaTransferRecord | null): {
  providerTxId?: string;
  sessionId?: string;
} {
  if (!data) return {};
  const providerTxId =
    typeof data.id === "string" && data.id.trim() ? data.id.trim() : undefined;
  const sessionId =
    typeof data.sessionId === "string" && data.sessionId.trim()
      ? data.sessionId.trim()
      : undefined;
  return { providerTxId, sessionId };
}

/**
 * Atomically credits Naira to a user's active Aella account.
 */
export async function atomicCreditNgnBalance(params: {
  userId: string;
  amount: number;
  reference?: string;
  providerTxId?: string;
  sessionId?: string;
  memo?: string;
  eventId?: string;
  feePaid?: number;
  grossAmount?: number;
  senderName?: string;
  senderAccountNumber?: string;
  senderBank?: string;
  session?: ClientSession;
}): Promise<{ success: boolean; newBalance: number }> {
  await connectDB();

  const dedupKey = params.eventId || params.reference;

  const credit = async (session?: ClientSession) => {
    let updatedAccount = await NgnAccount.findOneAndUpdate(
      { userId: params.userId, provider: "aella", status: "active" },
      {
        $inc: { balance: params.amount },
        $set: { status: "active" },
      },
      { returnDocument: "after", session: params.session || session },
    );

    if (!updatedAccount) {
      updatedAccount = await NgnAccount.findOneAndUpdate(
        { userId: params.userId },
        {
          $inc: { balance: params.amount },
          $set: { status: "active", provider: "aella" },
        },
        { returnDocument: "after", upsert: true, session: params.session || session },
      );
    }

    const newBalance = updatedAccount?.balance ?? params.amount;

    if (params.reference) {
      const now = new Date();
      await createTransactionRecord(
        {
          userId: params.userId,
          type: "DEPOSIT",
          status: "CONFIRMED",
          chain: "fiat",
          network: "mainnet",
          toAddress: updatedAccount.accountNumber || "Aella MFB",
          fromAddress:
            params.senderName ||
            params.senderAccountNumber ||
            "NGN_BANK_TRANSFER",
          amount: params.amount.toString(),
          feePaid:
            params.feePaid !== undefined ? params.feePaid.toString() : "0",
          token: "NGN",
          bankDetails: {
            bankName: updatedAccount.bankName || "Aella MFB",
            accountNumber: updatedAccount.accountNumber ?? undefined,
            accountName: updatedAccount.accountName ?? undefined,
            reference: params.reference,
            senderName: params.senderName,
            senderAccountNumber: params.senderAccountNumber,
            senderBank: params.senderBank,
          },
          ...(params.providerTxId || params.sessionId
            ? {
                bankVerification: {
                  provider: "aella",
                  status: "CONFIRMED",
                  sessionId: params.sessionId ?? null,
                  lastCheckedAt: now,
                  verifiedSettledAt: now,
                },
              }
            : {}),
          memo:
            params.memo ||
            `Naira Deposit (₦${params.amount.toLocaleString()})`,
          txHash: dedupKey,
          providerTxId: params.providerTxId ?? null,
          executedAt: now,
        },
        {
          audit: systemAuditContext("webhook:aella_deposit"),
          session: params.session || session,
        },
      );
    }

    return newBalance;
  };

  if (params.session) {
    const newBalance = await credit(params.session);
    invalidateBalanceCache(params.userId);
    return { success: true, newBalance };
  }
  if (!dedupKey) {
    const newBalance = await credit();
    invalidateBalanceCache(params.userId);
    return { success: true, newBalance };
  }

  const session = await mongoose.startSession();
  try {
    let newBalance = 0;
    await session.withTransaction(async () => {
      newBalance = await credit(session);
    });
    invalidateBalanceCache(params.userId);
    return { success: true, newBalance };
  } catch (error: unknown) {
    if ((error as { code?: number })?.code !== 11000) {
      throw error;
    }

    const existing = await Transaction.findOne({ txHash: dedupKey });
    if (!existing) {
      throw error;
    }

    console.log(`[Credit] Duplicate transaction ignored, hash: ${dedupKey}`);
    const acc = await NgnAccount.findOne({
      userId: params.userId,
      provider: "aella",
    }).lean<INgnAccount>();
    return { success: true, newBalance: acc?.balance || 0 };
  } finally {
    await session.endSession();
  }
}

export {
  calculateNgnWithdrawalFee,
};

// ── Environment & Config ──

function getBaseUrl(): string {
  const url = environment.AELLA_BASE_URL || process.env.AELLA_BASE_URL;
  if (!url) return "https://api.aellaapp.com";
  return url.replace(/\/+$/, "");
}

function getApiKey(): string {
  const key = environment.AELLA_API_KEY || environment.AELLA_SANDBOX_KEY

  if (!key) {
    throw new Error("Banking key is missing");
  }
  return key;
}

// ── Base HTTP Helper ──

async function aellaRequest<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const apiKey = getApiKey();
  const url = `${getBaseUrl()}${endpoint}`;
  const method = options.method || "GET";

  console.log(`[Aella] API Request: ${method} ${url}`);

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    Accept: "application/json",
    ...((options.headers as Record<string, string>) || {}),
  };

  const startTime = Date.now();
  try {
    const timeoutMs = method === "POST" ? 15000 : 8000;
    const res = await fetch(url, {
      ...options,
      headers,
      signal: options.signal || AbortSignal.timeout(timeoutMs),
    });

    const duration = Date.now() - startTime;
    const responseText = await res.text();
    let data: any;

    try {
      data = JSON.parse(responseText);
    } catch {
      data = { raw: responseText };
    }

    if (!res.ok) {
      console.error(
        `[Aella] ❌ ${method} ${endpoint} failed (${res.status}) [${duration}ms]:`,
        formatOneLineError(data),
      );
      const error: any = new Error(
        data?.message || data?.error || data?.title || `Aella API error (${res.status})`,
      );
      error.status = res.status;
      error.data = data;
      throw error;
    }

    console.log(`[Aella] ✅ ${method} ${endpoint} succeeded (${res.status}) [${duration}ms]`);
    return data as T;
  } catch (err: any) {
    if (err.name === "TimeoutError" || err.name === "AbortError") {
      console.error(`[Aella] Timeout on ${method} ${endpoint}`);
      const timeoutErr: any = new Error("Request timed out");
      timeoutErr.status = 504;
      throw timeoutErr;
    }
    throw err;
  }
}

const MONTH_MAP: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
  january: "01", february: "02", march: "03", april: "04", june: "06",
  july: "07", august: "08", september: "09", october: "10", november: "11", december: "12",
};

export function normalizeAellaDob(rawDob: string): string {
  if (!rawDob) return "";
  const cleaned = rawDob.trim().split("T")[0];
  const parts = cleaned.split(/[-/\s.]+/);
  if (parts.length === 3) {
    let year = "";
    let month = "";
    let day = "";
    if (parts[0].length === 4) {
      // YYYY-MM-DD
      year = parts[0];
      const m = parts[1].toLowerCase();
      month = MONTH_MAP[m] || parts[1].padStart(2, "0");
      day = parts[2].padStart(2, "0");
    } else if (parts[2].length === 4) {
      // DD-MM-YYYY or DD-Mon-YYYY
      year = parts[2];
      const m = parts[1].toLowerCase();
      month = MONTH_MAP[m] || parts[1].padStart(2, "0");
      day = parts[0].padStart(2, "0");
    }
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  }
  const d = new Date(rawDob);
  if (!isNaN(d.getTime())) {
    return d.toISOString().split("T")[0];
  }
  return cleaned;
}

// ── Identity & BVN Resolution ──

export interface AellaBvnResolutionData {
  firstName: string;
  lastName: string;
  middleName?: string;
  gender: "Male" | "Female";
  dateOfBirth: string; // normalized YYYY-MM-DD
  rawDateOfBirth?: string;
  photo?: string;
  nin?: string;
}

/**
 * Resolves a Bank Verification Number (BVN) via Aella Identity API.
 * Pulls official legal identity from NIBSS (names, DOB, gender).
 */
export async function resolveAellaBvn(bvn: string): Promise<AellaBvnResolutionData> {
  const cleanBvn = String(bvn || "").trim();
  if (!cleanBvn || cleanBvn.length !== 11) {
    throw new Error("BVN must be exactly 11 digits");
  }

  const res = await aellaRequest<{
    success: boolean;
    message: string;
    data: {
      firstName: string;
      lastName: string;
      middleName?: string;
      gender: string;
      dateOfBirth: string;
      photo?: string;
      nin?: string;
    };
    status: number;
  }>(`/identity/bvn/resolve?bvn=${cleanBvn}`);

  if (!res.data || !res.data.firstName || !res.data.lastName) {
    throw new Error(res.message || "Unable to resolve BVN identity details");
  }

  const rawDob = res.data.dateOfBirth || "";
  const normalizedDob = normalizeAellaDob(rawDob);

  return {
    firstName: res.data.firstName.trim(),
    lastName: res.data.lastName.trim(),
    middleName: res.data.middleName ? res.data.middleName.trim() : "",
    gender: (res.data.gender || "Male").toLowerCase() === "female" ? "Female" : "Male",
    dateOfBirth: normalizedDob,
    rawDateOfBirth: rawDob,
    photo: res.data.photo,
    nin: res.data.nin,
  };
}

// ── Static Virtual Account Creation ──

export interface CreateAellaStaticAccountParams {
  firstName: string;
  lastName: string;
  middleName?: string;
  bvn: string;
  dob: string; // YYYY-MM-DD
  gender: "Male" | "Female";
  settlementWalletId?: string;
}

export interface AellaStaticAccountResult {
  id: string;
  accountNumber: string;
  accountName: string;
  bankName: string;
  currency: string;
  virtual: boolean;
  raw: any;
}

/**
 * Provisions a permanent static virtual account at Aella MFB (POST /wallets/virtual/static).
 * Note: middleName is required (empty string "" if omitted).
 */
export async function createAellaStaticAccount(
  params: CreateAellaStaticAccountParams,
): Promise<AellaStaticAccountResult> {
  const payload = {
    firstName: params.firstName.trim(),
    middleName: params.middleName?.trim() || "",
    lastName: params.lastName.trim(),
    bvn: params.bvn.trim(),
    dob: normalizeAellaDob(params.dob),
    gender: params.gender,
    ...(params.settlementWalletId ? { settlementWalletId: params.settlementWalletId } : {}),
  };

  const res = await aellaRequest<{
    success: boolean;
    message: string;
    data: {
      id: string;
      accountNumber: string;
      accountName: string;
      bankName: string;
      currency: string;
      virtual: boolean;
      balance: number;
    };
    status: number;
  }>("/wallets/virtual/static", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  if (!res.data?.accountNumber) {
    throw new Error(res.message || "Failed to generate account number");
  }

  return {
    id: res.data.id,
    accountNumber: res.data.accountNumber,
    accountName: res.data.accountName,
    bankName: res.data.bankName || "Aella MFB",
    currency: res.data.currency || "NGN",
    virtual: res.data.virtual ?? true,
    raw: res.data,
  };
}

// ── Bank Name Enquiry & Transfers ──

/**
 * Detects whether a bank code, name, or alias refers specifically to Aella MFB.
 * Supports CBN code (090614), Paystack code (50315), Centiiv code (090614), and name aliases.
 */
export function isAellaBank(identifier?: string | null): boolean {
  if (!identifier) return false;
  const clean = String(identifier).toLowerCase().trim();
  return (
    clean === "090614" ||
    clean === "50315" ||
    clean.includes("aella") ||
    clean.includes("flourish")
  );
}

/**
 * Resolves a Nigerian bank account name via Aella Payout Name Enquiry.
 */
export async function aellaBankNameEnquiry(params: {
  bankCode: string;
  accountNumber: string;
}): Promise<{ accountName: string; bankName: string }> {
  const { bankCode, accountNumber } = params;
  const res = await aellaRequest<{
    success: boolean;
    message: string;
    data: {
      bankName: string;
      accountName: string;
    };
  }>(`/transfers/name-enquiry?bankCode=${bankCode}&accountNumber=${accountNumber}`);

  if (!res.data?.accountName) {
    throw new Error(res.message || "Account could not be resolved");
  }

  return {
    accountName: res.data.accountName,
    bankName: res.data.bankName,
  };
}

/**
 * Executes a single bank transfer payout via Aella Payout API (POST /transfers).
 */
export async function aellaBankTransfer(params: {
  bankCode: string;
  accountNumber: string;
  amount: number;
  currency?: string;
  narration?: string;
  reference?: string;
  walletId?: string;
}): Promise<{
  reference: string;
  providerTxId?: string;
  sessionId?: string;
  status: string;
  raw: any;
}> {
  const payload = {
    bankCode: params.bankCode,
    accountNumber: params.accountNumber,
    amount: params.amount,
    currency: params.currency || "NGN",
    narration: params.narration || "Jumpa payout",
    reference: params.reference || `wd-${Date.now()}-${generateId("tx").slice(0, 8)}`,
    ...(params.walletId ? { walletId: params.walletId } : {}),
  };

  const res = await aellaRequest<{
    success: boolean;
    message: string;
    data: AellaTransferRecord;
    status: number;
  }>("/transfers", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  const { providerTxId, sessionId } = extractAellaIds(res.data);

  return {
    reference: payload.reference,
    providerTxId,
    sessionId,
    status: res.data?.status || "PENDING",
    raw: res.data,
  };
}

export interface AellaTransferStatusResult {
  ok: boolean;
  status: "SUCCESSFUL" | "FAILED" | "PENDING" | "NOT_FOUND";
  providerTxId?: string;
  sessionId?: string;
  failureReason?: string;
  amount?: string;
  recipientName?: string;
  recipientBank?: string;
  raw: any;
}

/**
 * Queries Aella Payout Verification API (GET /transfers/verify?reference={reference})
 * to check the real-time status of an outbound bank payout.
 */
export async function queryAellaTransferStatus(
  reference: string,
): Promise<AellaTransferStatusResult> {
  const cleanRef = String(reference || "").trim();
  if (!cleanRef) {
    return { ok: false, status: "NOT_FOUND", raw: null };
  }

  try {
    const res = await aellaRequest<{
      success: boolean;
      message: string;
      data?: {
        id?: string;
        narration?: string;
        status?: string;
        amount?: string | number;
        externalReference?: string;
        fee?: string | number;
        currency?: string;
        sessionId?: string;
        receiverName?: string;
        receiverBank?: string;
        receiverAccountNumber?: string;
        receiverBankCode?: string;
        failureReason?: string;
        message?: string;
        [key: string]: any;
      };
      status: number;
    }>(`/transfers/verify?reference=${encodeURIComponent(cleanRef)}`);

    const data = res.data;
    const rawStatus = String(data?.status || res.message || "").toLowerCase();
    const { providerTxId, sessionId } = extractAellaIds(data);

    if (rawStatus === "success" || rawStatus === "successful") {
      return {
        ok: true,
        status: "SUCCESSFUL",
        providerTxId,
        sessionId,
        amount: data?.amount !== undefined ? String(data.amount) : undefined,
        recipientName: data?.receiverName,
        recipientBank: data?.receiverBank,
        raw: data,
      };
    }

    if (
      rawStatus === "failed" ||
      rawStatus === "reversed" ||
      rawStatus === "rejected" ||
      rawStatus === "declined"
    ) {
      return {
        ok: true,
        status: "FAILED",
        providerTxId,
        sessionId,
        failureReason: data?.failureReason || data?.message || "Transfer declined by destination bank",
        raw: data,
      };
    }

    return {
      ok: true,
      status: "PENDING",
      providerTxId,
      sessionId,
      raw: data,
    };
  } catch (err: any) {
    const msg = String(err?.message || err?.data?.message || "").toLowerCase();
    if (
      err?.status === 400 ||
      err?.status === 404 ||
      msg.includes("not found")
    ) {
      return {
        ok: false,
        status: "NOT_FOUND",
        raw: err?.data,
      };
    }
    throw err;
  }
}

// ── Withdrawal Orchestrator ──

export interface WithdrawAellaNgnFiatParams {
  userId: string;
  amount: number;
  accountNumber: string;
  bankName: string;
  bankCode?: string;
  accountName: string;
  narration?: string;
}

/** Aella didn't answer the payout in time, so it may still go through. */
export class PayoutUnconfirmedError extends Error {}

/**
 * Executes a verified NGN bank withdrawal via Aella Payout API.
 * Log the error for review if it fails. No auto refund.
 * Throws `PayoutUnconfirmedError` when Aella times out; the withdrawal then stays PENDING.
 */
export async function withdrawAellaNgnFiat(params: WithdrawAellaNgnFiatParams): Promise<{
  reference: string;
  fee: number;
  totalDebited: number;
  transactionId: string;
  status: string;
}> {
  await connectDB();

  const { userId, amount, accountNumber, bankName, bankCode, accountName, narration } = params;

  if (amount < 100) {
    throw new Error("Minimum withdrawal amount is ₦100");
  }

  const fee = calculateNgnWithdrawalFee(amount);
  const totalDebited = amount + fee;

  // 1. Daily limit validation
  const limitCheck = await assertDailyTransactionLimit({
    userId,
    amount,
    tokenOrCurrency: "NGN",
  });

  // 2. Resolve destination bank code
  let resolvedBankCode = bankCode?.trim();
  let resolvedBankName = bankName?.trim();

  if (!resolvedBankCode) {
    const matched = findNigerianBank(bankName);
    if (matched) {
      resolvedBankCode = matched.code;
      resolvedBankName = matched.name;
    }
  }

  if (!resolvedBankCode) {
    throw new Error(`Could not find a valid bank code for "${bankName}". Please select your bank again.`);
  }

  // 3. Locate active user NGN account
  const account = await NgnAccount.findOne({
    userId,
    status: "active",
    provider: "aella",
  });

  if (!account || (account.balance || 0) < totalDebited) {
    throw new Error(`Insufficient funds. You need at least ₦${totalDebited.toLocaleString()}.`);
  }

  const reference = generateTransactionReference();

  // Reserve the debit and create the reconciliation record atomically.
  const withdrawalSession = await mongoose.startSession();
  let transaction: any;
  try {
    await withdrawalSession.withTransaction(async () => {
      await atomicDebitNgnBalance({
        userId,
        amount: totalDebited,
        memo: `Withdrawal of ₦${amount} to ${accountNumber} (${resolvedBankName})`,
        session: withdrawalSession,
      });
      const withdrawalAudit = await captureRequestAuditContext();
      transaction = await createTransactionRecord(
        {
          userId,
          type: "WITHDRAW",
          status: "PENDING",
          chain: "fiat",
          network: "mainnet",
          fromAddress: account.accountNumber ?? undefined,
          toAddress: `${resolvedBankName} - ${accountNumber}`,
          amount: amount.toString(),
          amountInUsd: limitCheck.amountInUsd,
          feePaid: fee.toString(),
          token: "NGN",
          bankDetails: {
            bankName: resolvedBankName,
            bankCode: resolvedBankCode,
            accountNumber,
            accountName,
            reference,
          },
          memo: narration || `Jumpa payout to ${accountName}`,
          txHash: reference,
          executedAt: new Date(),
        },
        { audit: withdrawalAudit, session: withdrawalSession },
      );
    });
  } finally {
    await withdrawalSession.endSession();
  }

  // 6. Dispatch transfer to Aella Payout API
  try {
    const aellaResult = await aellaBankTransfer({
      bankCode: resolvedBankCode,
      accountNumber,
      amount,
      currency: "NGN",
      narration: narration || `Jumpa payout to ${accountName}`,
      reference,
    });

    // Update transaction with upstream provider IDs and status
    const now = new Date();
    const normalizedStatus = String(aellaResult.status || "").toUpperCase();
    const isImmediateSuccess = normalizedStatus === "SUCCESS" || normalizedStatus === "SUCCESSFUL";
    const transferUpdate: Record<string, any> = {
      status: isImmediateSuccess ? "CONFIRMED" : "PENDING",
      "bankVerification.provider": "aella",
      "bankVerification.status": aellaResult.status,
      "bankVerification.lastCheckedAt": now,
    };
    if (aellaResult.providerTxId) {
      transferUpdate.providerTxId = aellaResult.providerTxId;
    }
    if (aellaResult.sessionId) {
      transferUpdate["bankVerification.sessionId"] = aellaResult.sessionId;
    }
    if (isImmediateSuccess) {
      transferUpdate["bankVerification.verifiedSettledAt"] = now;
    }

    await Transaction.findByIdAndUpdate(transaction._id, {
      $set: transferUpdate,
    });

    logUserActivity({
      userId,
      action: "WITHDRAWAL_INITIATED",
      details: {
        provider: "aella",
        amount,
        fee,
        totalDebited,
        accountNumber,
        bankName,
        reference,
      },
    }).catch(() => { });

    createNotification({
      userId,
      tab: "transactions",
      title: "Withdrawal Initiated",
      body: `Your withdrawal of ₦${amount.toLocaleString()} to ${bankName} (${accountNumber}) has been submitted.`,
      type: "WITHDRAWAL_INITIATED",
      link: "/transactions",
    }).catch(() => { });

    return {
      reference,
      fee,
      totalDebited,
      transactionId: String(transaction._id),
      status: aellaResult.status,
    };
  } catch (error: any) {
    // A timeout (ours or Aella's 504) can still pay out, so it stays PENDING for the webhook or status check.
    const unconfirmed = error?.status === 504;
    console.error(
      `[Payout Error] Transfer ${reference} ${unconfirmed ? "unconfirmed" : "failed"}:`,
      formatOneLineError(error),
    );

    if (!unconfirmed) {
      const errIds = extractAellaIds(error?.data?.data ?? error?.data);
      const failUpdate: Record<string, any> = {
        status: "FAILED",
        errorMessage: error?.message || "Bank payout failure",
        "bankVerification.provider": "aella",
        "bankVerification.status": "FAILED",
        "bankVerification.lastCheckedAt": new Date(),
      };
      if (errIds.providerTxId) failUpdate.providerTxId = errIds.providerTxId;
      if (errIds.sessionId) failUpdate["bankVerification.sessionId"] = errIds.sessionId;
      await Transaction.findByIdAndUpdate(transaction._id, {
        $set: failUpdate,
      });
    }

    createNotification({
      userId,
      tab: "transactions",
      title: "Withdrawal Under Review",
      body: `Your withdrawal of ₦${amount.toLocaleString()} encountered a processing delay and is under review. Ref: ${reference}`,
      type: "SECURITY_ALERT",
      link: "/transactions",
    }).catch(() => { });

    if (unconfirmed) throw new PayoutUnconfirmedError(error.message);
    throw new Error(
      error?.data?.message || error?.message || "Withdrawal failed with the banking provider. Please contact support.",
    );
  }
}

/**
 * Verifies an Aella webhook signature (HMAC-SHA512).
 */
export function verifyAellaWebhookSignature(
  rawBody: string | Buffer,
  signature: string,
): boolean {
  if (!signature) return false;

  const key = environment.AELLA_API_KEY || environment.AELLA_SANDBOX_KEY;

  if (!key) {
    console.error("[Aella Webhook] Secret key missing for signature verification");
    return false;
  }

  try {
    const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : String(rawBody);
    const computed = crypto
      .createHmac("sha512", key)
      .update(bodyStr)
      .digest("hex");

    return crypto.timingSafeEqual(
      Buffer.from(computed, "utf8"),
      Buffer.from(signature, "utf8"),
    );
  } catch (err: any) {
    console.error("[Aella Webhook] Signature verification exception:", err.message);
    return false;
  }
}

/**
 * Transfers funds from user's active Aella NGN wallet to Jumpa's operating balance.
 */
export async function transferToOfficialJumpaWallet(params: {
  userId: string;
  amount: number;
  narration: string;
  reference?: string;
}): Promise<{ success: boolean; reference: string; fromAccount: string }> {
  await connectDB();

  const userAccount = await NgnAccount.findOne({
    userId: params.userId,
    provider: "aella",
    status: "active",
  }).lean<INgnAccount>();

  if (!userAccount || !userAccount.accountNumber) {
    throw new Error("Please create an active Naira account first");
  }

  const currentBalance = Number(userAccount.balance ?? 0);
  if (currentBalance < params.amount) {
    throw new Error("Insufficient NGN wallet balance");
  }

  const reference = params.reference || generateId("bill");

  await atomicDebitNgnBalance({
    userId: params.userId,
    amount: params.amount,
    memo: params.narration,
  });

  return {
    success: true,
    reference,
    fromAccount: userAccount.accountNumber,
  };
}

/**
 * Refunds funds back to user's Aella NGN wallet if a downstream provider fails.
 */
export async function refundFromOfficialJumpaWallet(params: {
  userId: string;
  amount: number;
  narration: string;
  reference?: string;
}): Promise<boolean> {
  await connectDB();
  try {
    await atomicCreditNgnBalance({
      userId: params.userId,
      amount: params.amount,
      memo: params.narration,
      reference: params.reference || generateId("bill"),
    });
    return true;
  } catch (err: any) {
    console.error("[Aella] Failed to refund user wallet balance:", err);
    return false;
  }
}

export interface ActiveAellaNgnAccount {
  balance: number;
  accountNumber: string | null;
  bankName: string;
  bankCode: string;
  accountName: string | null;
}

/**
 * Returns the user's active Aella NGN account (balance + banking details), or null if none exists.
 */
export async function getActiveAellaNgnAccount(
  userId: string,
): Promise<ActiveAellaNgnAccount | null> {
  if (!userId || userId === "UNKNOWN") return null;
  await connectDB();

  const acct = await NgnAccount.findOne({
    userId,
    provider: "aella",
    status: "active",
  }).lean<INgnAccount | null>();

  if (!acct) return null;

  return {
    balance: Number(acct.balance ?? 0),
    accountNumber: acct.accountNumber?.trim() || null,
    bankName: acct.bankName?.trim() || "Aella MFB",
    bankCode: acct.bankCode?.trim() || "090614",
    accountName: acct.accountName?.trim() || null,
  };
}
