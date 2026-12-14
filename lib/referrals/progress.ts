import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { createNotification } from "@/lib/functions/notificationFunctions";
import { recordUserActivity } from "@/lib/functions/userFunctions";
import { KYC_VERIFIED_FILTER } from "@/lib/kyc";
import {
  type CampaignWindow,
  getCampaignWindow,
  isInCampaign,
} from "@/lib/referrals/campaign";
import { firstName } from "@/lib/referrals/names";
import {
  formatClaimTime,
  formatRewardNaira,
  QUALIFYING_TRANSACTION,
  REFERRAL_REWARD_NGN,
  REQUIRE_FIRST_TRADE,
  rewardClaimableAt,
} from "@/lib/referrals/rules";
import { formatOneLineError } from "@/lib/utils/api-best-practices";
import { type IKYCSchema, KYCSchema } from "@/models/KYCSchema";
import { NgnAccount } from "@/models/NgnAccount";
import { type IReferral, Referral } from "@/models/Referral";
import { ReferralReward } from "@/models/ReferralReward";
import { Transaction } from "@/models/Transaction";
import { type IUser, User } from "@/models/User";
import { type IWallet, Wallet } from "@/models/Wallet";

/**
 * Moves referrals through joined → kyc_verified → rewarded (or duplicate_id).
 * Runs when a referred user passes KYC or completes a ramp (`checkReferralSoon`),
 * and on a cron (`sweepReferrals`) that catches anything those hooks missed.
 */

export type ReferralOutcome =
  | "not_referred"
  | "outside_campaign"
  | "already_rewarded"
  | "awaiting_kyc"
  | "awaiting_phone_verification"
  | "awaiting_referrer_kyc"
  | "awaiting_transaction"
  | "account_suspended"
  | "duplicate_id"
  | "rewarded";

export type ReferralDeps = {
  connect: () => Promise<unknown>;
  now: () => Date;
  campaign: () => CampaignWindow;
  /** The friend's first deposit or trade is a step (`REQUIRE_FIRST_TRADE`). */
  requireTrade: boolean;
  /** Tells both sides; runs after the rewards are saved. */
  notifyRewarded: (referral: IReferral) => Promise<void>;
};

export const defaultReferralDeps: ReferralDeps = {
  connect: connectDB,
  now: () => new Date(),
  campaign: getCampaignWindow,
  requireTrade: REQUIRE_FIRST_TRADE,
  notifyRewarded: notifyBothSides,
};

/** What is already known about a referred user, so a batch can skip the lookups. */
type KnownFacts = {
  kycVerified?: boolean;
  phoneVerified?: boolean;
  referrerKycVerified?: boolean;
  accountSuspended?: boolean;
  qualifyingTxId?: string | null;
};

const SWEEP_FETCH_BATCH_SIZE = 5000;
const SWEEP_KYC_CHUNK_SIZE = 1500;
const SWEEP_TX_CHUNK_SIZE = 1000;
const SWEEP_CONCURRENCY = 4;

/** Every status but active; older user rows have no status and count as active. */
const NOT_ACTIVE_STATUSES: ReadonlySet<string> = new Set([
  "pending",
  "banned",
  "suspended",
  "deleted",
]);
const NOT_ACTIVE: { $in: Exclude<IUser["status"], "active">[] } = {
  $in: ["pending", "banned", "suspended", "deleted"],
};

/** Re-checks one user's own referral (and any kyc_verified referrals they referred) without blocking the caller. */
export function checkReferralSoon(userId: string | null | undefined): void {
  if (!userId || !getCampaignWindow().start) return;
  evaluateReferral(userId).catch((err) =>
    console.warn(
      `[Referrals] Check for ${userId} failed: ${formatOneLineError(err)}`,
    ),
  );
  // If this user just finished KYC and had friends waiting on their referrer KYC, evaluate them now.
  evaluateReferrerPendingReferrals(userId).catch((err) =>
    console.warn(
      `[Referrals] Referrer follow-up check for ${userId} failed: ${formatOneLineError(err)}`,
    ),
  );
}

async function evaluateReferrerPendingReferrals(
  referrerId: string,
  deps: ReferralDeps = defaultReferralDeps,
): Promise<void> {
  await deps.connect();
  const waiting = await Referral.find({
    referrerId,
    status: "kyc_verified",
  }).lean<IReferral[]>();
  for (const ref of waiting) {
    await advanceReferral(ref, deps);
  }
}

export async function evaluateReferral(
  referredUserId: string,
  deps: ReferralDeps = defaultReferralDeps,
): Promise<ReferralOutcome> {
  await deps.connect();
  const referral = await Referral.findOne({ referredUserId }).lean<IReferral>();
  if (!referral) return "not_referred";
  return advanceReferral(referral, deps);
}

async function advanceReferral(
  referral: IReferral,
  deps: ReferralDeps,
  known: KnownFacts = {},
): Promise<ReferralOutcome> {
  if (referral.status === "rewarded") return "already_rewarded";
  if (referral.status === "duplicate_id") return "duplicate_id";
  const window = deps.campaign();
  if (!isInCampaign(window, referral.createdAt)) return "outside_campaign";

  if (referral.status === "joined") {
    const verified =
      known.kycVerified ??
      Boolean(
        await KYCSchema.exists({
          userId: referral.referredUserId,
          ...KYC_VERIFIED_FILTER,
        }),
      );
    if (!verified) return "awaiting_kyc";
    await Referral.updateOne(
      { _id: referral._id, status: "joined" },
      { $set: { status: "kyc_verified", kycVerifiedAt: deps.now() } },
    );
  }

  let txId: string | null = null;
  if (deps.requireTrade) {
    txId =
      known.qualifyingTxId !== undefined
        ? known.qualifyingTxId
        : ((await findQualifyingTransactions([referral.referredUserId])).get(
            referral.referredUserId,
          ) ?? null);
    if (!txId) return "awaiting_transaction";
  }
  if (!isInCampaign(window, deps.now())) return "outside_campaign";

  // Refuse to reward if either side is not an active user.
  const blocked =
    known.accountSuspended ??
    Boolean(
      await User.exists({
        _id: { $in: [referral.referrerId, referral.referredUserId] },
        status: NOT_ACTIVE,
      }),
    );
  if (blocked) return "account_suspended";

  // Require the referred user to have verified their phone number.
  const phoneVerified =
    known.phoneVerified ??
    Boolean(
      await User.exists({
        _id: referral.referredUserId,
        phoneNumberVerified: true,
      }),
    );
  if (!phoneVerified) return "awaiting_phone_verification";

  // Require the referrer to be KYC-verified before granting rewards.
  // Prevents self-referral bypass where an alt completes KYC before the primary account.
  const referrerVerified =
    known.referrerKycVerified ??
    Boolean(
      await KYCSchema.exists({
        userId: referral.referrerId,
        ...KYC_VERIFIED_FILTER,
      }),
    );
  if (!referrerVerified) return "awaiting_referrer_kyc";

  if (await sharesRewardedIdentity(referral)) {
    await Referral.updateOne(
      { _id: referral._id, status: { $in: ["joined", "kyc_verified"] } },
      { $set: { status: "duplicate_id" } },
    );
    return "duplicate_id";
  }

  return (await grantReferralRewards(referral, txId, deps))
    ? "rewarded"
    : "already_rewarded";
}

/** Normalizes a KYC date-of-birth string into YYYY-MM-DD when possible. */
export function normalizeDob(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(2, "0")}`;
  }
  const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, "0")}-${dmyMatch[1].padStart(2, "0")}`;
  }
  return trimmed.toLowerCase();
}

/** Extracts sorted unique alphabetic tokens (len >= 2) from KYC name details. */
export function extractNameTokens(
  details: IKYCSchema["details"] | null | undefined,
): string[] {
  if (!details) return [];
  const raw =
    details.fullName?.trim() ||
    [details.firstName, details.middleName, details.lastName]
      .filter(Boolean)
      .join(" ");
  if (!raw) return [];
  const tokens = raw
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  return [...new Set(tokens)].sort();
}

/**
 * True when two KYC name token sets represent the same person (requires >= 2 tokens
 * each; handles swapped middle/last names and omitted middle names across ID types).
 */
export function namesMatch(tokensA: string[], tokensB: string[]): boolean {
  if (tokensA.length < 2 || tokensB.length < 2) return false;
  const [smaller, larger] =
    tokensA.length <= tokensB.length
      ? [tokensA, new Set(tokensB)]
      : [tokensB, new Set(tokensA)];
  return smaller.every((t) => larger.has(t));
}

function dobQueryVariants(
  raw: string,
  normalized: string,
): (string | RegExp)[] {
  const variants: (string | RegExp)[] = [raw.trim(), normalized];
  const m = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const [, y, mo, d] = m;
    variants.push(
      `${d}-${mo}-${y}`,
      `${d}/${mo}/${y}`,
      new RegExp(`^${y}-${mo}-${d}`),
    );
  }
  return variants;
}

/**
 * One reward per person: true when the friend shares a KYC ID number OR
 * verified person identity (same DOB + matching name tokens across different
 * document types such as NIN vs Driver's Licence) with the referrer or with
 * another account that was already rewarded as a friend.
 */
async function sharesRewardedIdentity(referral: IReferral): Promise<boolean> {
  const own = await KYCSchema.findOne(
    { userId: referral.referredUserId },
    "idNumber details.fullName details.firstName details.middleName details.lastName details.dateOfBirth",
  ).lean<Pick<IKYCSchema, "idNumber" | "details">>();
  if (!own) return false;

  const matchedUserIds = new Set<string>();

  // 1. Exact ID number match (case and spacing ignored).
  const idKey = own.idNumber?.trim().toUpperCase();
  if (idKey) {
    const sameId: string[] = await KYCSchema.distinct("userId", {
      userId: { $ne: referral.referredUserId },
      idNumber: { $nin: [null, ""] },
      $expr: {
        $eq: [{ $toUpper: { $trim: { input: "$idNumber" } } }, idKey],
      },
    });
    for (const uid of sameId) matchedUserIds.add(uid);
  }

  // 2. Cross-document person match: same normalized DOB + matching name tokens.
  const ownDobRaw = own.details?.dateOfBirth;
  const ownDob = normalizeDob(ownDobRaw);
  const ownTokens = extractNameTokens(own.details);
  if (ownDobRaw && ownDob && ownTokens.length >= 2) {
    const sameDobDocs = await KYCSchema.find(
      {
        userId: { $ne: referral.referredUserId },
        "details.dateOfBirth": { $in: dobQueryVariants(ownDobRaw, ownDob) },
      },
      "userId details.fullName details.firstName details.middleName details.lastName details.dateOfBirth",
    ).lean<Pick<IKYCSchema, "userId" | "details">[]>();

    for (const doc of sameDobDocs) {
      if (normalizeDob(doc.details?.dateOfBirth) !== ownDob) continue;
      if (namesMatch(ownTokens, extractNameTokens(doc.details))) {
        matchedUserIds.add(doc.userId);
      }
    }
  }

  if (matchedUserIds.size === 0) return false;
  if (matchedUserIds.has(referral.referrerId)) return true;
  return Boolean(
    await Referral.exists({
      referredUserId: { $in: [...matchedUserIds] },
      status: "rewarded",
    }),
  );
}

/** Naira credits that carry a sender bank but are Jumpa's own money: reward claims and old-account moves. */
const JUMPA_NAIRA_CREDIT_REF = /^(rclm_|FOSSAPAY-MOVE-)/;

type CandidateRow = {
  _id: string;
  userId: string;
  type: string;
  token: string;
  fromAddress?: string | null;
  senderAccountNumber?: string | null;
};

/**
 * Each user's earliest move that meets `QUALIFYING_TRANSACTION`, keyed by user id:
 * a USDC/USDT ramp, a Naira bank deposit, or USDC/USDT from a wallet outside Jumpa.
 * `amount` is stored as a string, so it is converted before comparing.
 */
export async function findQualifyingTransactions(
  userIds: string[],
): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map();
  const tokens = QUALIFYING_TRANSACTION.tokens.map(
    (t) => new RegExp(`^${t}$`, "i"),
  );
  const rows = await Transaction.aggregate<CandidateRow>([
    {
      $match: {
        userId: { $in: userIds },
        status: "CONFIRMED",
        network: "mainnet",
        $or: [
          {
            type: { $in: [...QUALIFYING_TRANSACTION.tradeTypes] },
            token: { $in: tokens },
          },
          { type: "DEPOSIT", chain: { $ne: "fiat" }, token: { $in: tokens } },
          {
            type: "DEPOSIT",
            token: "NGN",
            // Only the bank-deposit webhook names a sender bank; refunds and transfers between users don't.
            "bankDetails.senderBank": { $nin: [null, ""] },
            txHash: { $not: JUMPA_NAIRA_CREDIT_REF },
          },
        ],
      },
    },
    {
      $addFields: {
        numericAmount: {
          $convert: {
            input: {
              $replaceAll: { input: "$amount", find: ",", replacement: "" },
            },
            to: "double",
            onError: 0,
            onNull: 0,
          },
        },
      },
    },
    {
      $match: {
        $or: [
          {
            token: "NGN",
            numericAmount: { $gte: QUALIFYING_TRANSACTION.minNgn },
          },
          {
            token: { $ne: "NGN" },
            numericAmount: { $gte: QUALIFYING_TRANSACTION.minUsd },
          },
        ],
      },
    },
    { $sort: { createdAt: 1, _id: 1 } },
    {
      $project: {
        userId: 1,
        type: 1,
        token: 1,
        fromAddress: 1,
        senderAccountNumber: "$bankDetails.senderAccountNumber",
      },
    },
  ]);

  const deposits = rows.filter((row) => row.type === "DEPOSIT");
  const [jumpaAccounts, jumpaWallets] = await Promise.all([
    jumpaAccountNumbers(deposits),
    jumpaWalletAddresses(deposits),
  ]);

  const qualifying = new Map<string, string>();
  for (const row of rows) {
    if (qualifying.has(row.userId)) continue;
    if (
      row.type === "DEPOSIT" &&
      !isOutsideMoney(row, jumpaAccounts, jumpaWallets)
    ) {
      continue;
    }
    qualifying.set(row.userId, row._id);
  }
  return qualifying;
}

/** A deposit counts only when it came from a bank account or wallet Jumpa doesn't hold. */
function isOutsideMoney(
  row: CandidateRow,
  jumpaAccounts: Set<string>,
  jumpaWallets: Set<string>,
): boolean {
  if (row.token === "NGN") {
    const sender = row.senderAccountNumber?.trim();
    return !sender || !jumpaAccounts.has(sender);
  }
  const from = cryptoSender(row.fromAddress);
  return from !== null && !jumpaWallets.has(walletKey(from));
}

/** The deposit's sender address, or null when the chain didn't tell us one. */
function cryptoSender(raw: string | null | undefined): string | null {
  const from = raw?.trim();
  return from && from !== "unknown" ? from : null;
}

const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const STELLAR_ADDRESS = /^G[A-Z2-7]{55}$/;
const TRON_ADDRESS = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;

/** EVM addresses are stored lowercase; other chains are case-sensitive. */
function walletKey(address: string): string {
  return EVM_ADDRESS.test(address) ? address.toLowerCase() : address;
}

/** Sender account numbers among these Naira deposits that belong to a Jumpa account. */
async function jumpaAccountNumbers(rows: CandidateRow[]): Promise<Set<string>> {
  const senders = [
    ...new Set(
      rows
        .filter((row) => row.token === "NGN")
        .map((row) => row.senderAccountNumber?.trim())
        .filter((n): n is string => Boolean(n)),
    ),
  ];
  if (senders.length === 0) return new Set();
  const owned: string[] = await NgnAccount.distinct("accountNumber", {
    accountNumber: { $in: senders },
  });
  return new Set(owned);
}

/** Sender addresses among these crypto deposits that belong to a Jumpa wallet. */
async function jumpaWalletAddresses(
  rows: CandidateRow[],
): Promise<Set<string>> {
  const senders = [
    ...new Set(
      rows
        .filter((row) => row.token !== "NGN")
        .map((row) => cryptoSender(row.fromAddress))
        .filter((a): a is string => a !== null)
        .map(walletKey),
    ),
  ];
  if (senders.length === 0) return new Set();

  const evm = senders.filter((a) => EVM_ADDRESS.test(a));
  const xlm = senders.filter((a) => STELLAR_ADDRESS.test(a));
  const trx = senders.filter((a) => TRON_ADDRESS.test(a));
  const sol = senders.filter(
    (a) =>
      !EVM_ADDRESS.test(a) && !STELLAR_ADDRESS.test(a) && !TRON_ADDRESS.test(a),
  );
  // Only the branches with addresses, so the unindexed xlm/trx fields are scanned only when needed.
  const branches = [
    evm.length > 0 && { address: { $in: evm } },
    evm.length > 0 && { "addresses.eth": { $in: evm } },
    evm.length > 0 && { "addresses.base": { $in: evm } },
    sol.length > 0 && { "addresses.sol": { $in: sol } },
    xlm.length > 0 && { "addresses.xlm": { $in: xlm } },
    trx.length > 0 && { "addresses.trx": { $in: trx } },
  ].filter(Boolean) as Record<string, unknown>[];

  const wallets = await Wallet.find(
    { $or: branches },
    "address addresses",
  ).lean<Pick<IWallet, "address" | "addresses">[]>();
  const owned = new Set<string>();
  for (const w of wallets) {
    for (const a of [
      w.address,
      w.addresses?.eth,
      w.addresses?.base,
      w.addresses?.sol,
      w.addresses?.xlm,
      w.addresses?.trx,
    ]) {
      if (a) owned.add(walletKey(a));
    }
  }
  return owned;
}

/** Pays both sides once. False when another run already paid this referral. */
async function grantReferralRewards(
  referral: IReferral,
  qualifyingTxId: string | null,
  deps: ReferralDeps,
): Promise<boolean> {
  const rewardedAt = deps.now();
  let granted = false;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      granted = false;
      const claimed = await Referral.updateOne(
        { _id: referral._id, status: { $ne: "rewarded" } },
        { $set: { status: "rewarded", rewardedAt, qualifyingTxId } },
        { session },
      );
      if (claimed.modifiedCount === 0) return;
      await ReferralReward.create(
        [
          {
            userId: referral.referrerId,
            referralId: referral._id,
            role: "referrer",
            amount: REFERRAL_REWARD_NGN.referrer,
          },
          {
            userId: referral.referredUserId,
            referralId: referral._id,
            role: "referred",
            amount: REFERRAL_REWARD_NGN.referred,
          },
        ],
        { session, ordered: true },
      );
      granted = true;
    });
  } catch (err) {
    // The unique {referralId, role} index: a concurrent run paid it first.
    if ((err as { code?: number })?.code === 11000) return false;
    throw err;
  } finally {
    await session.endSession();
  }

  if (granted) {
    await deps
      .notifyRewarded({
        ...referral,
        status: "rewarded",
        rewardedAt,
        qualifyingTxId,
      })
      .catch((err) =>
        console.warn(
          `[Referrals] Rewarded ${referral._id} but could not notify: ${formatOneLineError(err)}`,
        ),
      );
  }
  return granted;
}

async function notifyBothSides(referral: IReferral): Promise<void> {
  const friend = await User.findById(
    referral.referredUserId,
    "name jumpaTag",
  ).lean<Pick<IUser, "name" | "jumpaTag">>();
  const friendName = firstName(friend) ?? "Your friend";
  const claimFrom = formatClaimTime(rewardClaimableAt(referral.createdAt));
  const sides = [
    {
      userId: referral.referrerId,
      role: "referrer",
      amount: REFERRAL_REWARD_NGN.referrer,
      title: "Referral reward earned",
      body: `${friendName} ${referral.qualifyingTxId ? "made their first deposit or trade" : "verified their identity"}. You can claim ${formatRewardNaira(REFERRAL_REWARD_NGN.referrer)} from ${claimFrom}.`,
    },
    {
      userId: referral.referredUserId,
      role: "referred",
      amount: REFERRAL_REWARD_NGN.referred,
      title: "Welcome reward earned",
      body: `You earned ${formatRewardNaira(REFERRAL_REWARD_NGN.referred)} for joining with a friend's invite. Claim it in Referrals from ${claimFrom}.`,
    },
  ] as const;

  await Promise.all(
    sides.flatMap((side) => [
      createNotification({
        userId: side.userId,
        tab: "activities",
        type: "REFERRAL_REWARD",
        title: side.title,
        body: side.body,
        metadata: {
          referralId: referral._id,
          role: side.role,
          amount: side.amount,
        },
        link: "/referrals",
      }),
      recordUserActivity({
        userId: side.userId,
        action: "REFERRAL_REWARDED",
        details: {
          referralId: referral._id,
          role: side.role,
          amount: side.amount,
          qualifyingTxId: referral.qualifyingTxId,
        },
      }),
    ]),
  );
}

export type SweepSummary = {
  checked: number;
  rewarded: number;
  awaitingKyc: number;
  awaitingPhoneVerification: number;
  awaitingReferrerKyc: number;
  awaitingTransaction: number;
  accountSuspended: number;
  duplicateId: number;
  failed: number;
};

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const idx = next++;
      results[idx] = await fn(items[idx]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker()),
  );
  return results;
}

/** Walks every unrewarded referral from the campaign. Safe to run concurrently. */
export async function sweepReferrals(
  deps: ReferralDeps = defaultReferralDeps,
): Promise<SweepSummary> {
  const summary: SweepSummary = {
    checked: 0,
    rewarded: 0,
    awaitingKyc: 0,
    awaitingPhoneVerification: 0,
    awaitingReferrerKyc: 0,
    awaitingTransaction: 0,
    accountSuspended: 0,
    duplicateId: 0,
    failed: 0,
  };
  const window = deps.campaign();
  if (!window.start || !isInCampaign(window, deps.now())) return summary;
  await deps.connect();

  // Fetch only the fields needed to evaluate/advance referrals in large batches.
  const referrals = await Referral.find(
    {
      status: { $in: ["joined", "kyc_verified"] },
      createdAt: {
        $gte: window.start,
        ...(window.end ? { $lt: window.end } : {}),
      },
    },
    "_id referrerId referredUserId status createdAt",
  )
    .batchSize(SWEEP_FETCH_BATCH_SIZE)
    .lean<IReferral[]>();

  if (referrals.length === 0) return summary;

  // Deterministic oldest-first order (cheap in memory; avoids DB merge-sort).
  referrals.sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );

  const joinedIds = [
    ...new Set(
      referrals
        .filter((r) => r.status === "joined")
        .map((r) => r.referredUserId),
    ),
  ];
  const kycVerifiedIds = [
    ...new Set(
      referrals
        .filter((r) => r.status === "kyc_verified")
        .map((r) => r.referredUserId),
    ),
  ];

  // Track A (joined KYC) and Track B (already-kyc_verified qualifying txs) run in parallel.
  const [newlyVerifiedSet, qualifying] = await Promise.all([
    (async () => {
      const chunks = chunkArray(joinedIds, SWEEP_KYC_CHUNK_SIZE);
      const lists = await mapWithConcurrency(
        chunks,
        SWEEP_CONCURRENCY,
        (chunk) =>
          KYCSchema.find(
            { userId: { $in: chunk }, ...KYC_VERIFIED_FILTER },
            { userId: 1, _id: 0 },
          ).lean<{ userId: string }[]>(),
      );
      const set = new Set<string>();
      for (const list of lists) {
        for (const doc of list) set.add(doc.userId);
      }
      return set;
    })(),
    (async () => {
      if (!deps.requireTrade || kycVerifiedIds.length === 0) {
        return new Map<string, string>();
      }
      const chunks = chunkArray(kycVerifiedIds, SWEEP_TX_CHUNK_SIZE);
      const maps = await mapWithConcurrency(
        chunks,
        SWEEP_CONCURRENCY,
        (chunk) => findQualifyingTransactions(chunk),
      );
      const merged = new Map<string, string>();
      for (const m of maps) {
        for (const [k, v] of m) merged.set(k, v);
      }
      return merged;
    })(),
  ]);

  // Promote newly KYC-verified `joined` referrals in bulk and check their qualifying txs.
  const newlyVerifiedRefIds = referrals
    .filter(
      (r) => r.status === "joined" && newlyVerifiedSet.has(r.referredUserId),
    )
    .map((r) => r._id);

  if (newlyVerifiedRefIds.length > 0) {
    const promotedAt = deps.now();
    const [, newlyVerifiedQualifying] = await Promise.all([
      mapWithConcurrency(
        chunkArray(newlyVerifiedRefIds, SWEEP_KYC_CHUNK_SIZE),
        SWEEP_CONCURRENCY,
        (chunk) =>
          Referral.updateMany(
            { _id: { $in: chunk }, status: "joined" },
            { $set: { status: "kyc_verified", kycVerifiedAt: promotedAt } },
          ),
      ),
      deps.requireTrade
        ? (async () => {
            const chunks = chunkArray(
              [...newlyVerifiedSet],
              SWEEP_TX_CHUNK_SIZE,
            );
            const maps = await mapWithConcurrency(
              chunks,
              SWEEP_CONCURRENCY,
              (chunk) => findQualifyingTransactions(chunk),
            );
            const merged = new Map<string, string>();
            for (const m of maps) {
              for (const [k, v] of m) merged.set(k, v);
            }
            return merged;
          })()
        : Promise.resolve(new Map<string, string>()),
    ]);
    for (const [k, v] of newlyVerifiedQualifying) qualifying.set(k, v);
  }

  // Filter out referrals still waiting on KYC or a qualifying transaction before querying User/referrer KYC.
  const eligible: IReferral[] = [];
  for (const referral of referrals) {
    if (
      referral.status === "joined" &&
      !newlyVerifiedSet.has(referral.referredUserId)
    ) {
      summary.checked += 1;
      summary.awaitingKyc += 1;
      continue;
    }
    if (deps.requireTrade && !qualifying.has(referral.referredUserId)) {
      summary.checked += 1;
      summary.awaitingTransaction += 1;
      continue;
    }
    eligible.push(
      referral.status === "joined"
        ? { ...referral, status: "kyc_verified" }
        : referral,
    );
  }

  if (eligible.length === 0) return summary;

  // Fetch User (status + phoneNumberVerified in one query) and referrer KYC only for eligible referrals.
  const eligibleReferredIds = [
    ...new Set(eligible.map((r) => r.referredUserId)),
  ];
  const eligibleReferrerIds = [...new Set(eligible.map((r) => r.referrerId))];
  const eligibleAllUserIds = [
    ...new Set([...eligibleReferredIds, ...eligibleReferrerIds]),
  ];

  const [userLists, referrerKycLists] = await Promise.all([
    mapWithConcurrency(
      chunkArray(eligibleAllUserIds, SWEEP_KYC_CHUNK_SIZE),
      SWEEP_CONCURRENCY,
      (chunk) =>
        User.find(
          { _id: { $in: chunk } },
          { _id: 1, status: 1, phoneNumberVerified: 1 },
        ).lean<Pick<IUser, "_id" | "status" | "phoneNumberVerified">[]>(),
    ),
    mapWithConcurrency(
      chunkArray(eligibleReferrerIds, SWEEP_KYC_CHUNK_SIZE),
      SWEEP_CONCURRENCY,
      (chunk) =>
        KYCSchema.find(
          { userId: { $in: chunk }, ...KYC_VERIFIED_FILTER },
          { userId: 1, _id: 0 },
        ).lean<{ userId: string }[]>(),
    ),
  ]);

  const blockedUsers = new Set<string>();
  const phoneVerified = new Set<string>();
  for (const list of userLists) {
    for (const u of list) {
      if (u.status && NOT_ACTIVE_STATUSES.has(u.status)) {
        blockedUsers.add(u._id);
      }
      if (u.phoneNumberVerified === true) {
        phoneVerified.add(u._id);
      }
    }
  }
  const referrerVerified = new Set<string>();
  for (const list of referrerKycLists) {
    for (const doc of list) referrerVerified.add(doc.userId);
  }

  for (const referral of eligible) {
    summary.checked += 1;
    try {
      const outcome = await advanceReferral(referral, deps, {
        kycVerified: true,
        phoneVerified: phoneVerified.has(referral.referredUserId),
        referrerKycVerified: referrerVerified.has(referral.referrerId),
        accountSuspended:
          blockedUsers.has(referral.referrerId) ||
          blockedUsers.has(referral.referredUserId),
        qualifyingTxId: qualifying.get(referral.referredUserId) ?? null,
      });
      if (outcome === "rewarded") summary.rewarded += 1;
      else if (outcome === "awaiting_kyc") summary.awaitingKyc += 1;
      else if (outcome === "awaiting_phone_verification")
        summary.awaitingPhoneVerification += 1;
      else if (outcome === "awaiting_referrer_kyc")
        summary.awaitingReferrerKyc += 1;
      else if (outcome === "awaiting_transaction")
        summary.awaitingTransaction += 1;
      else if (outcome === "account_suspended") summary.accountSuspended += 1;
      else if (outcome === "duplicate_id") summary.duplicateId += 1;
    } catch (err) {
      summary.failed += 1;
      console.error(
        `[Referrals] Sweep could not advance ${referral._id}: ${formatOneLineError(err)}`,
      );
    }
  }

  return summary;
}
