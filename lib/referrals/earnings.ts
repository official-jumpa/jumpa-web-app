import mongoose, { type ClientSession } from "mongoose";
import { connectDB } from "@/lib/db";
import { atomicCreditNgnBalance } from "@/lib/functions/aellaFunctions";
import { createNotification } from "@/lib/functions/notificationFunctions";
import { recordUserActivity } from "@/lib/functions/userFunctions";
import {
  CLAIM_DELAY_HOURS,
  formatClaimTime,
  formatRewardNaira,
  rewardClaimableAt,
} from "@/lib/referrals/rules";
import { generateId } from "@/lib/schema-ids";
import { formatOneLineError } from "@/lib/utils/api-best-practices";
import { NgnAccount } from "@/models/NgnAccount";
import { Referral } from "@/models/Referral";
import { ReferralReward } from "@/models/ReferralReward";
import { type IUser, User } from "@/models/User";

export type ReferralEarnings = {
  /** Everything ever earned, in naira. */
  total: number;
  /** Unclaimed and past `CLAIM_DELAY_HOURS`: can be claimed now. */
  available: number;
  /** Unclaimed but still inside `CLAIM_DELAY_HOURS`. */
  locked: number;
  /** When the next locked reward can be claimed (ISO), or null. */
  nextUnlockAt: string | null;
  claimed: number;
};

type UnclaimedReward = { _id: string; amount: number; unlocksAt: Date };

/** A user's unclaimed rewards, each with when it can be claimed. */
async function unclaimedRewards(
  userId: string,
  session: ClientSession | null = null,
): Promise<UnclaimedReward[]> {
  const rewards = await ReferralReward.find(
    { userId, claimId: null },
    "_id amount referralId createdAt",
  )
    .session(session)
    .lean<
      { _id: string; amount: number; referralId: string; createdAt: Date }[]
    >();
  if (rewards.length === 0) return [];
  const referrals = await Referral.find(
    { _id: { $in: [...new Set(rewards.map((r) => r.referralId))] } },
    "createdAt",
  )
    .session(session)
    .lean<{ _id: string; createdAt: Date }[]>();
  const signedUpAt = new Map(referrals.map((r) => [r._id, r.createdAt]));
  // No referral row to read the sign-up from: count from when it was granted.
  return rewards.map((r) => ({
    _id: r._id,
    amount: r.amount,
    unlocksAt: rewardClaimableAt(signedUpAt.get(r.referralId) ?? r.createdAt),
  }));
}

function splitByUnlock(rewards: UnclaimedReward[], now: Date) {
  const ready = rewards.filter((r) => r.unlocksAt <= now);
  const locked = rewards.filter((r) => r.unlocksAt > now);
  const nextUnlock = locked.reduce<Date | null>(
    (soonest, r) => (!soonest || r.unlocksAt < soonest ? r.unlocksAt : soonest),
    null,
  );
  return { ready, locked, nextUnlock };
}

const sumOf = (rewards: { amount: number }[]) =>
  rewards.reduce((sum, r) => sum + r.amount, 0);

export async function getReferralEarnings(
  userId: string,
  now: Date = new Date(),
  connect: () => Promise<unknown> = connectDB,
): Promise<ReferralEarnings> {
  await connect();
  const user = await User.findById(userId, "status").lean<
    Pick<IUser, "status">
  >();
  if (user && user.status !== "active") {
    return { total: 0, available: 0, locked: 0, nextUnlockAt: null, claimed: 0 };
  }
  const [unclaimed, claimedRows] = await Promise.all([
    unclaimedRewards(userId),
    ReferralReward.aggregate<{ sum: number }>([
      { $match: { userId, claimId: { $ne: null } } },
      { $group: { _id: null, sum: { $sum: "$amount" } } },
    ]),
  ]);
  const { ready, locked, nextUnlock } = splitByUnlock(unclaimed, now);
  const claimed = claimedRows[0]?.sum ?? 0;
  return {
    total: sumOf(unclaimed) + claimed,
    available: sumOf(ready),
    locked: sumOf(locked),
    nextUnlockAt: nextUnlock?.toISOString() ?? null,
    claimed,
  };
}

/** A Naira account that can receive the claim; the credit would otherwise create a bare one. */
export async function hasClaimableNairaAccount(
  userId: string,
): Promise<boolean> {
  await connectDB();
  const account = await NgnAccount.exists({
    userId,
    provider: "aella",
    status: "active",
    accountNumber: { $type: "string", $ne: "" },
  });
  return Boolean(account);
}

export type ReferralClaimErrorCode =
  | "ACCOUNT_SUSPENDED"
  | "NO_NAIRA_ACCOUNT"
  | "NOTHING_TO_CLAIM"
  | "NOT_CLAIMABLE_YET";

export class ReferralClaimError extends Error {
  constructor(
    readonly code: ReferralClaimErrorCode,
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type CreditNaira = (credit: {
  userId: string;
  amount: number;
  claimId: string;
  session: ClientSession;
}) => Promise<number>;

export type ClaimDeps = {
  connect: () => Promise<unknown>;
  now: () => Date;
  hasNairaAccount: (userId: string) => Promise<boolean>;
  /** Adds the amount to the Naira balance inside the claim's transaction; returns the new balance. */
  creditNaira: CreditNaira;
  notifyClaimed: (
    userId: string,
    amount: number,
    claimId: string,
  ) => Promise<void>;
};

export const defaultClaimDeps: ClaimDeps = {
  connect: connectDB,
  now: () => new Date(),
  hasNairaAccount: hasClaimableNairaAccount,
  creditNaira: ({ userId, amount, claimId, session }) =>
    atomicCreditNgnBalance({
      userId,
      amount,
      reference: claimId,
      eventId: claimId,
      memo: `Referral earnings (${formatRewardNaira(amount)})`,
      senderName: "Jumpa Referral Rewards",
      senderBank: "Jumpa Rewards",
      session,
    }).then((res) => res.newBalance),
  notifyClaimed,
};

export type ReferralClaim = {
  claimId: string;
  amount: number;
  newBalance: number;
};

/** Moves every claimable reward into the Naira wallet in one transaction; locked ones stay. */
export async function claimReferralEarnings(
  userId: string,
  deps: ClaimDeps = defaultClaimDeps,
): Promise<ReferralClaim> {
  await deps.connect();
  const user = await User.findById(userId, "status").lean<
    Pick<IUser, "status">
  >();
  if (user && user.status !== "active") {
    throw new ReferralClaimError(
      "ACCOUNT_SUSPENDED",
      403,
      "Your account is not eligible to claim referral rewards.",
    );
  }
  if (!(await deps.hasNairaAccount(userId))) {
    throw new ReferralClaimError(
      "NO_NAIRA_ACCOUNT",
      409,
      "Create your Naira account first, then claim your earnings into it.",
    );
  }

  const claimId = generateId("rclm");
  let result: ReferralClaim | null = null;
  let lockedUntil: Date | null = null;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      result = null;
      lockedUntil = null;
      const { ready: rewards, nextUnlock } = splitByUnlock(
        await unclaimedRewards(userId, session),
        deps.now(),
      );
      if (rewards.length === 0) {
        lockedUntil = nextUnlock;
        return;
      }

      const amount = sumOf(rewards);
      const marked = await ReferralReward.updateMany(
        { _id: { $in: rewards.map((r) => r._id) }, claimId: null },
        { $set: { claimId, claimedAt: deps.now() } },
        { session },
      );
      // A concurrent claim took some of them; abort so nothing is paid twice.
      if (marked.modifiedCount !== rewards.length) {
        throw new ReferralClaimError(
          "NOTHING_TO_CLAIM",
          409,
          "This claim is already being processed.",
        );
      }
      const newBalance = await deps.creditNaira({
        userId,
        amount,
        claimId,
        session,
      });
      result = { claimId, amount, newBalance };
    });
  } finally {
    await session.endSession();
  }

  const claim = result as ReferralClaim | null;
  const until = lockedUntil as Date | null;
  if (!claim && until) {
    throw new ReferralClaimError(
      "NOT_CLAIMABLE_YET",
      409,
      `You can claim from ${formatClaimTime(until)}. Rewards unlock ${CLAIM_DELAY_HOURS} hours after sign-up.`,
    );
  }
  if (!claim) {
    throw new ReferralClaimError(
      "NOTHING_TO_CLAIM",
      400,
      "You have no referral earnings to claim yet.",
    );
  }
  await deps
    .notifyClaimed(userId, claim.amount, claim.claimId)
    .catch((err) =>
      console.warn(
        `[Referrals] Claim ${claim.claimId} paid but not notified: ${formatOneLineError(err)}`,
      ),
    );
  return claim;
}

async function notifyClaimed(
  userId: string,
  amount: number,
  claimId: string,
): Promise<void> {
  await Promise.all([
    createNotification({
      userId,
      tab: "transactions",
      type: "REFERRAL_CLAIMED",
      title: "Referral earnings claimed",
      body: `${formatRewardNaira(amount)} was added to your Naira wallet.`,
      metadata: { amount, token: "NGN", txHash: claimId },
      link: "/ngn-account",
    }),
    recordUserActivity({
      userId,
      action: "REFERRAL_EARNINGS_CLAIMED",
      details: { amount, claimId },
    }),
  ]);
}
