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
import { type IReferral, Referral } from "@/models/Referral";
import { ReferralReward } from "@/models/ReferralReward";
import { Transaction } from "@/models/Transaction";
import { type IUser, User } from "@/models/User";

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
  /** The friend's first trade is a step (`REQUIRE_FIRST_TRADE`). */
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

const SWEEP_BATCH_SIZE = 200;

/** Re-checks one user's own referral (and any kyc_verified referrals they referred) without blocking the caller. */
export function checkReferralSoon(
  userId: string | null | undefined,
): void {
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
  const waiting = await Referral.find(
    { referrerId, status: "kyc_verified" },
  ).lean<IReferral[]>();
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
        status: { $ne: "active" },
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

function dobQueryVariants(raw: string, normalized: string): (string | RegExp)[] {
  const variants: (string | RegExp)[] = [raw.trim(), normalized];
  const m = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const [, y, mo, d] = m;
    variants.push(`${d}-${mo}-${y}`, `${d}/${mo}/${y}`, new RegExp(`^${y}-${mo}-${d}`));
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

/**
 * Each user's earliest completed ramp that meets the rule, keyed by user id.
 * `amount` is stored as a string, so it is converted before comparing.
 */
export async function findQualifyingTransactions(
  userIds: string[],
): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map();
  const rows = await Transaction.aggregate<{ _id: string; txId: string }>([
    {
      $match: {
        userId: { $in: userIds },
        type: { $in: [...QUALIFYING_TRANSACTION.types] },
        status: "CONFIRMED",
        network: "mainnet",
        token: {
          $in: QUALIFYING_TRANSACTION.tokens.map(
            (t) => new RegExp(`^${t}$`, "i"),
          ),
        },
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
    { $match: { numericAmount: { $gte: QUALIFYING_TRANSACTION.minAmount } } },
    { $sort: { createdAt: 1 } },
    { $group: { _id: "$userId", txId: { $first: "$_id" } } },
  ]);
  return new Map(rows.map((row) => [row._id, row.txId]));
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
      body: `${friendName} ${referral.qualifyingTxId ? "made their first trade" : "verified their identity"}. You can claim ${formatRewardNaira(REFERRAL_REWARD_NGN.referrer)} from ${claimFrom}.`,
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

/** Walks every unrewarded referral from the campaign in batches. Safe to run concurrently. */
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

  // A row whose status changes mid-walk can come round twice; granting is idempotent.
  const cursor = Referral.find({
    status: { $in: ["joined", "kyc_verified"] },
    createdAt: {
      $gte: window.start,
      ...(window.end ? { $lt: window.end } : {}),
    },
  })
    .sort({ createdAt: 1 })
    .lean<IReferral[]>()
    .cursor({ batchSize: SWEEP_BATCH_SIZE });

  let batch: IReferral[] = [];
  for await (const referral of cursor) {
    batch.push(referral as IReferral);
    if (batch.length === SWEEP_BATCH_SIZE) {
      await sweepBatch(batch, deps, summary);
      batch = [];
    }
  }
  if (batch.length > 0) await sweepBatch(batch, deps, summary);
  return summary;
}

/** Prefetches KYC, blocked user status, and qualifying trades per batch. */
async function sweepBatch(
  batch: IReferral[],
  deps: ReferralDeps,
  summary: SweepSummary,
): Promise<void> {
  const joinedIds = batch
    .filter((r) => r.status === "joined")
    .map((r) => r.referredUserId);
  const referredIds = [...new Set(batch.map((r) => r.referredUserId))];
  const referrerIds = [...new Set(batch.map((r) => r.referrerId))];
  const allUserIds = [...new Set([...referrerIds, ...referredIds])];

  const [verifiedList, phoneVerifiedList, referrerVerifiedList, blockedList] =
    await Promise.all([
      joinedIds.length > 0
        ? KYCSchema.distinct("userId", {
            userId: { $in: joinedIds },
            ...KYC_VERIFIED_FILTER,
          })
        : Promise.resolve<string[]>([]),
      referredIds.length > 0
        ? User.distinct("_id", {
            _id: { $in: referredIds },
            phoneNumberVerified: true,
          })
        : Promise.resolve<string[]>([]),
      referrerIds.length > 0
        ? KYCSchema.distinct("userId", {
            userId: { $in: referrerIds },
            ...KYC_VERIFIED_FILTER,
          })
        : Promise.resolve<string[]>([]),
      allUserIds.length > 0
        ? User.distinct("_id", {
            _id: { $in: allUserIds },
            status: { $ne: "active" },
          })
        : Promise.resolve<string[]>([]),
    ]);

  const verified = new Set<string>(verifiedList);
  const phoneVerified = new Set<string>(phoneVerifiedList);
  const referrerVerified = new Set<string>(referrerVerifiedList);
  const blockedUsers = new Set<string>(blockedList);

  const candidates = batch.filter(
    (r) => r.status === "kyc_verified" || verified.has(r.referredUserId),
  );
  const qualifying = deps.requireTrade
    ? await findQualifyingTransactions(candidates.map((r) => r.referredUserId))
    : new Map<string, string>();

  for (const referral of batch) {
    summary.checked += 1;
    try {
      const outcome = await advanceReferral(referral, deps, {
        kycVerified:
          referral.status === "kyc_verified" ||
          verified.has(referral.referredUserId),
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
}
