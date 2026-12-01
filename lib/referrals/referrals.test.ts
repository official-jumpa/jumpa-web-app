import assert from "node:assert/strict";
import { randomBytes, randomInt } from "node:crypto";
import { after, before, describe, test } from "node:test";
import mongoose from "mongoose";
import { assertTestDatabase } from "@/lib/nimiq/test-db";

// The app's connectDB must never run here: with no URI it throws instead of reaching a real database.
process.env.MONGO_URI = "";

/** Throwaway database; rows are scoped by run id and never dropped. */
const TEST_MONGO_URI =
  process.env.REFERRAL_TEST_MONGO_URI ??
  "mongodb://127.0.0.1:27017/jumpa_referral_test?directConnection=true";
assertTestDatabase(TEST_MONGO_URI);

type Progress = typeof import("./progress");
type Earnings = typeof import("./earnings");

let progress: Progress;
let earnings: Earnings;
let models: {
  User: typeof import("@/models/User").User;
  Referral: typeof import("@/models/Referral").Referral;
  ReferralReward: typeof import("@/models/ReferralReward").ReferralReward;
  KYCSchema: typeof import("@/models/KYCSchema").KYCSchema;
  Transaction: typeof import("@/models/Transaction").Transaction;
  NgnAccount: typeof import("@/models/NgnAccount").NgnAccount;
  Wallet: typeof import("@/models/Wallet").Wallet;
};
let connected = false;

const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** Each run gets its own campaign, so rows from earlier runs fall outside it. */
const CAMPAIGN_START = new Date();
const DAY = 86_400_000;
let seq = 0;
const uid = (label: string) => `${label}_${RUN}_${++seq}`;

const notified: string[] = [];
/** With the trade step on; KYC-only cases pass `requireTrade: false`. */
function referralDeps(
  overrides: Partial<import("./progress").ReferralDeps> = {},
): import("./progress").ReferralDeps {
  return {
    connect: async () => {},
    now: () => new Date(),
    campaign: () => ({ start: CAMPAIGN_START, end: null }),
    requireTrade: true,
    notifyRewarded: async (referral) => {
      notified.push(referral._id);
    },
    ...overrides,
  };
}

async function referral(
  opts: { createdAt?: Date; referrerId?: string; status?: string } = {},
) {
  const now = opts.createdAt ?? new Date();
  const doc = {
    _id: uid("refr"),
    referrerId: opts.referrerId ?? uid("referrer"),
    referrerCode: "RTEST1",
    referredUserId: uid("friend"),
    status: opts.status ?? "joined",
    kycVerifiedAt: null,
    qualifyingTxId: null,
    rewardedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  await models.Referral.collection.insertOne(doc as never);
  return doc;
}

async function verifyPhone(userId: string) {
  await models.User.collection.updateOne(
    { _id: userId } as never,
    {
      $set: {
        status: "active",
        phoneNumberVerified: true,
        email: `${userId}@test.local`,
        emailVerified: true,
      },
    },
    { upsert: true },
  );
}

/** Sets a user's account status; null removes the field, as on older user rows. */
async function setUserStatus(userId: string, status: string | null) {
  await models.User.collection.updateOne(
    { _id: userId } as never,
    status === null ? { $unset: { status: "" } } : { $set: { status } },
  );
}

async function passKyc(
  userId: string,
  idNumber: string | null = null,
  details: { fullName?: string; dateOfBirth?: string } | null = null,
  opts: { verifyPhone?: boolean } = { verifyPhone: true },
) {
  if (opts.verifyPhone !== false) {
    await verifyPhone(userId);
  }
  await models.KYCSchema.collection.insertOne({
    _id: uid("kyc"),
    userId,
    status: "approved",
    isCompleted: true,
    idNumber,
    ...(details ? { details } : {}),
  } as never);
}

/** Unique per run, so rows left by earlier runs never match. */
const idNumber = () => uid("ID").toUpperCase();
const kycOnly = () => referralDeps({ requireTrade: false });
const rewardCount = (referralId: string) =>
  models.ReferralReward.countDocuments({ referralId });

async function ramp(
  userId: string,
  fields: Partial<{
    type: string;
    status: string;
    network: string;
    token: string;
    amount: string;
  }> = {},
) {
  const doc = {
    _id: uid("tx"),
    userId,
    type: "ONRAMP",
    status: "CONFIRMED",
    network: "mainnet",
    token: "USDC",
    amount: "10",
    createdAt: new Date(),
    ...fields,
  };
  await models.Transaction.collection.insertOne(doc as never);
  return doc._id;
}

/** An outside bank as the deposit webhook records it. */
const BANK = { senderBank: "GTBank", senderAccountNumber: "0123456789" };

/** A Naira credit; pass `{}` for one with no sender bank (transfers, refunds). */
async function nairaDeposit(
  userId: string,
  amount: string,
  bankDetails: Record<string, string> = BANK,
  txHash: string = uid("aella"),
  fields: Partial<{ status: string }> = {},
) {
  const doc = {
    _id: uid("tx"),
    userId,
    type: "DEPOSIT",
    status: "CONFIRMED",
    chain: "fiat",
    network: "mainnet",
    token: "NGN",
    amount,
    txHash,
    bankDetails,
    createdAt: new Date(),
    ...fields,
  };
  await models.Transaction.collection.insertOne(doc as never);
  return doc._id;
}

async function cryptoDeposit(
  userId: string,
  fromAddress: string,
  fields: Partial<{ token: string; amount: string; network: string }> = {},
) {
  const doc = {
    _id: uid("tx"),
    userId,
    type: "DEPOSIT",
    status: "CONFIRMED",
    chain: "base",
    network: "mainnet",
    token: "USDC",
    amount: "5",
    fromAddress,
    txHash: uid("0xhash"),
    createdAt: new Date(),
    ...fields,
  };
  await models.Transaction.collection.insertOne(doc as never);
  return doc._id;
}

const evmAddress = () => `0x${randomBytes(20).toString("hex")}`;

/** Another user's Jumpa wallet at this EVM address. */
async function jumpaWallet(address: string) {
  const lower = address.toLowerCase();
  await models.Wallet.collection.insertOne({
    _id: uid("wal"),
    userId: uid("owner"),
    address: lower,
    addresses: { eth: lower, base: lower, sol: uid("sol"), xlm: uid("xlm") },
  } as never);
}

/** Another user's Jumpa Naira account; returns its account number. */
async function jumpaNairaAccount() {
  const accountNumber = String(1_000_000_000 + randomInt(9_000_000_000));
  await models.NgnAccount.collection.insertOne({
    _id: uid("ngn"),
    userId: uid("owner"),
    currency: "NGN",
    provider: "aella",
    status: "active",
    accountNumber,
    balance: 0,
  } as never);
  return accountNumber;
}

const statusOf = async (id: string) =>
  (await models.Referral.findById(id).lean())?.status;

before(async () => {
  try {
    await mongoose.connect(TEST_MONGO_URI, { serverSelectionTimeoutMS: 2000 });
    connected = true;
  } catch {
    connected = false;
    return;
  }
  progress = await import("./progress");
  earnings = await import("./earnings");
  models = {
    User: (await import("@/models/User")).User,
    Referral: (await import("@/models/Referral")).Referral,
    ReferralReward: (await import("@/models/ReferralReward")).ReferralReward,
    KYCSchema: (await import("@/models/KYCSchema")).KYCSchema,
    Transaction: (await import("@/models/Transaction")).Transaction,
    NgnAccount: (await import("@/models/NgnAccount")).NgnAccount,
    Wallet: (await import("@/models/Wallet")).Wallet,
  };
  // The unique {referralId, role} index is what makes concurrent grants safe.
  await models.ReferralReward.createIndexes();
  await models.Referral.createIndexes();
});

after(async () => {
  if (connected) await mongoose.disconnect();
});

describe("evaluateReferral", () => {
  test("ignores users nobody referred", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    assert.equal(
      await progress.evaluateReferral(uid("stranger"), referralDeps()),
      "not_referred",
    );
  });

  test("does not pay sign-ups from before the campaign", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const r = await referral({
      createdAt: new Date(CAMPAIGN_START.getTime() - DAY),
    });
    await passKyc(r.referredUserId);
    await ramp(r.referredUserId);
    assert.equal(
      await progress.evaluateReferral(r.referredUserId, referralDeps()),
      "outside_campaign",
    );
    assert.equal(await statusOf(r._id), "joined");
  });

  test("waits for KYC, then for the trade", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const r = await referral();
    assert.equal(
      await progress.evaluateReferral(r.referredUserId, referralDeps()),
      "awaiting_kyc",
    );
    assert.equal(await statusOf(r._id), "joined");

    await passKyc(r.referredUserId);
    assert.equal(
      await progress.evaluateReferral(r.referredUserId, referralDeps()),
      "awaiting_transaction",
    );
    assert.equal(await statusOf(r._id), "kyc_verified");
  });

  test("only a confirmed mainnet USDC/USDT ramp of $5 or more qualifies", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const r = await referral();
    await passKyc(r.referrerId);
    await passKyc(r.referredUserId);
    await ramp(r.referredUserId, { amount: "4.99" });
    await ramp(r.referredUserId, { status: "PENDING", amount: "50" });
    await ramp(r.referredUserId, { network: "testnet", amount: "50" });
    await ramp(r.referredUserId, { type: "SWAP", amount: "50" });
    await ramp(r.referredUserId, { token: "XLM", amount: "50" });
    assert.equal(
      await progress.evaluateReferral(r.referredUserId, referralDeps()),
      "awaiting_transaction",
    );

    const txId = await ramp(r.referredUserId, {
      type: "OFFRAMP",
      token: "usdt",
      amount: "5",
    });
    assert.equal(
      await progress.evaluateReferral(r.referredUserId, referralDeps()),
      "rewarded",
    );

    const saved = await models.Referral.findById(r._id).lean();
    assert.equal(saved?.status, "rewarded");
    assert.equal(saved?.qualifyingTxId, txId);
    const rewards = await models.ReferralReward.find({
      referralId: r._id,
    }).lean();
    assert.deepEqual(
      rewards.map((w) => [w.role, w.userId, w.amount, w.claimId]).sort(),
      [
        ["referred", r.referredUserId, 200, null],
        ["referrer", r.referrerId, 500, null],
      ],
    );
    assert.equal(notified.filter((id) => id === r._id).length, 1);
  });

  test("a Naira bank deposit of ₦7,500 or more qualifies; Jumpa's own Naira doesn't", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const r = await referral();
    await passKyc(r.referrerId);
    await passKyc(r.referredUserId);
    const friend = r.referredUserId;
    await nairaDeposit(friend, "7,499");
    // A transfer from another Jumpa user, or a refund: no sender bank.
    await nairaDeposit(friend, "50000", {});
    await nairaDeposit(
      friend,
      "50000",
      { senderBank: "Jumpa Rewards" },
      uid("rclm_"),
    );
    await nairaDeposit(friend, "50000", BANK, `FOSSAPAY-MOVE-${uid("fp")}`);
    await nairaDeposit(friend, "50000", {
      senderBank: "Aella MFB",
      senderAccountNumber: await jumpaNairaAccount(),
    });
    await nairaDeposit(friend, "50000", BANK, uid("aella"), {
      status: "PENDING",
    });
    assert.equal(
      await progress.evaluateReferral(friend, referralDeps()),
      "awaiting_transaction",
    );

    const txId = await nairaDeposit(friend, "7,500.00");
    assert.equal(
      await progress.evaluateReferral(friend, referralDeps()),
      "rewarded",
    );
    assert.equal(
      (await models.Referral.findById(r._id).lean())?.qualifyingTxId,
      txId,
    );
  });

  test("USDC/USDT of $5 or more from a wallet outside Jumpa qualifies", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const r = await referral();
    await passKyc(r.referrerId);
    await passKyc(r.referredUserId);
    const friend = r.referredUserId;
    const jumpa = evmAddress();
    await jumpaWallet(jumpa);
    // Chains report checksummed EVM addresses; wallets store them lowercase.
    await cryptoDeposit(
      friend,
      jumpa.replace(/[a-f]/g, (c) => c.toUpperCase()),
      {
        amount: "100",
      },
    );
    await cryptoDeposit(friend, "unknown", { amount: "100" });
    await cryptoDeposit(friend, evmAddress(), { amount: "4.99" });
    await cryptoDeposit(friend, evmAddress(), { token: "ETH", amount: "100" });
    await cryptoDeposit(friend, evmAddress(), {
      network: "testnet",
      amount: "100",
    });
    assert.equal(
      await progress.evaluateReferral(friend, referralDeps()),
      "awaiting_transaction",
    );

    const txId = await cryptoDeposit(friend, evmAddress(), { token: "USDT" });
    assert.equal(
      await progress.evaluateReferral(friend, referralDeps()),
      "rewarded",
    );
    assert.equal(
      (await models.Referral.findById(r._id).lean())?.qualifyingTxId,
      txId,
    );
  });

  test("pays each referral once, even when checks race", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const r = await referral();
    await passKyc(r.referrerId);
    await passKyc(r.referredUserId);
    await ramp(r.referredUserId, { amount: "1,250.00" });

    const outcomes = await Promise.all(
      Array.from({ length: 5 }, () =>
        progress.evaluateReferral(r.referredUserId, referralDeps()),
      ),
    );
    assert.equal(outcomes.filter((o) => o === "rewarded").length, 1);
    assert.equal(
      await models.ReferralReward.countDocuments({ referralId: r._id }),
      2,
    );
    assert.equal(notified.filter((id) => id === r._id).length, 1);
    assert.equal(
      await progress.evaluateReferral(r.referredUserId, referralDeps()),
      "already_rewarded",
    );
  });

  test("grants nothing once the campaign has ended", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const r = await referral();
    await passKyc(r.referredUserId);
    await ramp(r.referredUserId);
    const ended = referralDeps({
      campaign: () => ({
        start: CAMPAIGN_START,
        end: new Date(Date.now() + DAY),
      }),
      now: () => new Date(Date.now() + 2 * DAY),
    });
    assert.equal(
      await progress.evaluateReferral(r.referredUserId, ended),
      "outside_campaign",
    );
    assert.equal(
      await models.ReferralReward.countDocuments({ referralId: r._id }),
      0,
    );
  });
});

describe("evaluateReferral without the trade step", () => {
  test("pays both sides once KYC passes", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const r = await referral();
    await passKyc(r.referrerId, idNumber());
    assert.equal(
      await progress.evaluateReferral(r.referredUserId, kycOnly()),
      "awaiting_kyc",
    );

    await passKyc(r.referredUserId, idNumber());
    assert.equal(
      await progress.evaluateReferral(r.referredUserId, kycOnly()),
      "rewarded",
    );
    const saved = await models.Referral.findById(r._id).lean();
    assert.equal(saved?.status, "rewarded");
    assert.equal(saved?.qualifyingTxId, null);
    assert.equal(await rewardCount(r._id), 2);
  });

  test("a referrer earns from every friend with their own ID", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const referrerId = uid("referrer");
    await passKyc(referrerId, idNumber());
    const friends = [
      await referral({ referrerId }),
      await referral({ referrerId }),
      await referral({ referrerId }),
    ];
    for (const r of friends) {
      await passKyc(r.referredUserId, idNumber());
      assert.equal(
        await progress.evaluateReferral(r.referredUserId, kycOnly()),
        "rewarded",
      );
    }
    assert.equal(
      await models.ReferralReward.countDocuments({
        userId: referrerId,
        role: "referrer",
      }),
      3,
    );
  });

  test("a friend with the referrer's ID earns nothing, whatever the case or spacing", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const referrerId = uid("referrer");
    const id = idNumber();
    await passKyc(referrerId, id);
    const r = await referral({ referrerId });
    await passKyc(r.referredUserId, ` ${id.toLowerCase()} `);

    assert.equal(
      await progress.evaluateReferral(r.referredUserId, kycOnly()),
      "duplicate_id",
    );
    assert.equal(await statusOf(r._id), "duplicate_id");
    assert.equal(await rewardCount(r._id), 0);
    assert.equal(
      await progress.evaluateReferral(r.referredUserId, kycOnly()),
      "duplicate_id",
    );
  });

  test("an ID already rewarded as a friend can't earn again on another account", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const id = idNumber();
    const first = await referral();
    await passKyc(first.referrerId, idNumber());
    await passKyc(first.referredUserId, id);
    assert.equal(
      await progress.evaluateReferral(first.referredUserId, kycOnly()),
      "rewarded",
    );

    const second = await referral();
    await passKyc(second.referrerId, idNumber());
    await passKyc(second.referredUserId, id);
    assert.equal(
      await progress.evaluateReferral(second.referredUserId, kycOnly()),
      "duplicate_id",
    );
    assert.equal(await rewardCount(second._id), 0);
  });

  test("a user with no status on file counts as active; a suspended one is blocked", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const open = await referral();
    await passKyc(open.referrerId, idNumber());
    await passKyc(open.referredUserId, idNumber());
    await setUserStatus(open.referrerId, null);
    await setUserStatus(open.referredUserId, null);
    assert.equal(
      await progress.evaluateReferral(open.referredUserId, kycOnly()),
      "rewarded",
    );

    const blocked = await referral();
    await passKyc(blocked.referrerId, idNumber());
    await passKyc(blocked.referredUserId, idNumber());
    await setUserStatus(blocked.referredUserId, "suspended");
    assert.equal(
      await progress.evaluateReferral(blocked.referredUserId, kycOnly()),
      "account_suspended",
    );
    assert.equal(await rewardCount(blocked._id), 0);
  });

  test("waits for phone verification before rewarding even when KYC passed", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const r = await referral();
    await passKyc(r.referrerId, idNumber());
    await passKyc(r.referredUserId, idNumber(), null, { verifyPhone: false });

    assert.equal(
      await progress.evaluateReferral(r.referredUserId, kycOnly()),
      "awaiting_phone_verification",
    );
    assert.equal(await rewardCount(r._id), 0);

    await verifyPhone(r.referredUserId);
    assert.equal(
      await progress.evaluateReferral(r.referredUserId, kycOnly()),
      "rewarded",
    );
    assert.equal(await rewardCount(r._id), 2);
  });

  test("waits for referrer KYC and catches self-referral even when alt verifies first", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const referrerId = uid("referrer");
    const id = idNumber();
    const r = await referral({ referrerId });
    await passKyc(r.referredUserId, id);

    // Referrer has not passed KYC yet: must not pay.
    assert.equal(
      await progress.evaluateReferral(r.referredUserId, kycOnly()),
      "awaiting_referrer_kyc",
    );
    assert.equal(await rewardCount(r._id), 0);

    // Once referrer verifies with the same ID, self-referral is caught.
    await passKyc(referrerId, id);
    assert.equal(
      await progress.evaluateReferral(r.referredUserId, kycOnly()),
      "duplicate_id",
    );
    assert.equal(await rewardCount(r._id), 0);
  });

  test("catches cross-document self-referral (NIN vs Driver's Licence) via name + DOB", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const referrerId = uid("referrer");
    await passKyc(referrerId, idNumber(), {
      fullName: "IDRIS BASHIR BALA",
      dateOfBirth: "1996-05-14",
    });
    const r = await referral({ referrerId });
    await passKyc(r.referredUserId, idNumber(), {
      fullName: "IDRIS BALA BASHIR",
      dateOfBirth: "1996-05-14",
    });

    assert.equal(
      await progress.evaluateReferral(r.referredUserId, kycOnly()),
      "duplicate_id",
    );
    assert.equal(await rewardCount(r._id), 0);
  });

  test("a friend with no ID number on file is not blocked", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const referrerId = uid("referrer");
    await passKyc(referrerId, null);
    const r = await referral({ referrerId });
    await passKyc(r.referredUserId, null);
    assert.equal(
      await progress.evaluateReferral(r.referredUserId, kycOnly()),
      "rewarded",
    );
  });
});

describe("sweepReferrals", () => {
  test("without the trade step, pays friends already verified and skips duplicate IDs", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const verified = await referral({ status: "kyc_verified" });
    await passKyc(verified.referrerId, idNumber());
    await passKyc(verified.referredUserId, idNumber());
    const referrerId = uid("referrer");
    const id = idNumber();
    await passKyc(referrerId, id);
    const self = await referral({ referrerId });
    await passKyc(self.referredUserId, id);

    const summary = await progress.sweepReferrals(kycOnly());
    assert.equal(summary.failed, 0);
    assert.ok(summary.duplicateId >= 1);
    assert.equal(await statusOf(verified._id), "rewarded");
    assert.equal(await rewardCount(verified._id), 2);
    assert.equal(await statusOf(self._id), "duplicate_id");
    assert.equal(await rewardCount(self._id), 0);
  });

  test("pays what the hooks missed and leaves the rest waiting", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const ready = await referral();
    await passKyc(ready.referrerId);
    await passKyc(ready.referredUserId);
    await ramp(ready.referredUserId, { amount: "25" });
    const noKyc = await referral();
    await ramp(noKyc.referredUserId, { amount: "25" });
    const noTrade = await referral();
    await passKyc(noTrade.referredUserId);
    const banked = await referral();
    await passKyc(banked.referrerId);
    await passKyc(banked.referredUserId);
    await nairaDeposit(banked.referredUserId, "10000");
    const recycled = await referral();
    await passKyc(recycled.referrerId);
    await passKyc(recycled.referredUserId);
    const jumpa = evmAddress();
    await jumpaWallet(jumpa);
    await cryptoDeposit(recycled.referredUserId, jumpa, { amount: "50" });
    await nairaDeposit(recycled.referredUserId, "50000", {
      senderBank: "Aella MFB",
      senderAccountNumber: await jumpaNairaAccount(),
    });

    const summary = await progress.sweepReferrals(referralDeps());
    assert.ok(summary.rewarded >= 2);
    assert.equal(summary.failed, 0);
    assert.equal(await statusOf(ready._id), "rewarded");
    assert.equal(await statusOf(banked._id), "rewarded");
    assert.equal(await statusOf(noKyc._id), "joined");
    assert.equal(await statusOf(noTrade._id), "kyc_verified");
    assert.equal(await statusOf(recycled._id), "kyc_verified");

    const again = await progress.sweepReferrals(referralDeps());
    assert.equal(again.rewarded, 0);
    assert.equal(
      await models.ReferralReward.countDocuments({ referralId: ready._id }),
      2,
    );
  });

  test("pays users with no status on file and skips suspended ones", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const open = await referral({ status: "kyc_verified" });
    await passKyc(open.referrerId, idNumber());
    await passKyc(open.referredUserId, idNumber());
    await setUserStatus(open.referrerId, null);
    await setUserStatus(open.referredUserId, null);
    const blocked = await referral({ status: "kyc_verified" });
    await passKyc(blocked.referrerId, idNumber());
    await passKyc(blocked.referredUserId, idNumber());
    await setUserStatus(blocked.referrerId, "suspended");

    const summary = await progress.sweepReferrals(kycOnly());
    assert.equal(summary.failed, 0);
    assert.equal(await statusOf(open._id), "rewarded");
    assert.equal(await statusOf(blocked._id), "kyc_verified");
    assert.equal(await rewardCount(blocked._id), 0);
  });

  test("does nothing while the campaign is off", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const off = referralDeps({ campaign: () => ({ start: null, end: null }) });
    assert.equal((await progress.sweepReferrals(off)).checked, 0);
  });
});

describe("claimReferralEarnings", () => {
  const HOUR = 3_600_000;

  /** Rewards from friends who signed up `signedUpAgo` ms ago; past the 24h wait by default. */
  async function unclaimed(
    userId: string,
    amounts: number[],
    signedUpAgo = 25 * HOUR,
  ) {
    for (const amount of amounts) {
      const friend = await referral({
        referrerId: userId,
        status: "rewarded",
        createdAt: new Date(Date.now() - signedUpAgo),
      });
      await models.ReferralReward.create({
        userId,
        referralId: friend._id,
        role: "referrer",
        amount,
      });
    }
  }

  function claimDeps(
    credits: { userId: string; amount: number; claimId: string }[],
    overrides: Partial<import("./earnings").ClaimDeps> = {},
  ): import("./earnings").ClaimDeps {
    return {
      connect: async () => {},
      now: () => new Date(),
      hasNairaAccount: async () => true,
      creditNaira: async ({ userId, amount, claimId, session }) => {
        // Writes inside the claim's transaction, like the real credit.
        await models.NgnAccount.updateOne(
          { userId, currency: "NGN", provider: "aella" },
          { $inc: { balance: amount } },
          { upsert: true, session },
        );
        credits.push({ userId, amount, claimId });
        return amount;
      },
      notifyClaimed: async () => {},
      ...overrides,
    };
  }

  test("needs a Naira account to pay into", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const userId = uid("user");
    await unclaimed(userId, [500]);
    await assert.rejects(
      earnings.claimReferralEarnings(
        userId,
        claimDeps([], { hasNairaAccount: async () => false }),
      ),
      { code: "NO_NAIRA_ACCOUNT" },
    );
    assert.equal(
      await models.ReferralReward.countDocuments({ userId, claimId: null }),
      1,
    );
  });

  test("moves every unclaimed reward once, then has nothing left", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const userId = uid("user");
    await unclaimed(userId, [500, 500, 200]);
    const credits: { userId: string; amount: number; claimId: string }[] = [];

    const claim = await earnings.claimReferralEarnings(
      userId,
      claimDeps(credits),
    );
    assert.equal(claim.amount, 1200);
    assert.match(claim.claimId, /^rclm_/);
    assert.deepEqual(credits, [
      { userId, amount: 1200, claimId: claim.claimId },
    ]);
    assert.equal(
      await models.ReferralReward.countDocuments({
        userId,
        claimId: claim.claimId,
      }),
      3,
    );

    await assert.rejects(
      earnings.claimReferralEarnings(userId, claimDeps(credits)),
      {
        code: "NOTHING_TO_CLAIM",
      },
    );
  });

  test("pays once when claims race", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const userId = uid("user");
    await unclaimed(userId, [500, 200]);
    const credits: { userId: string; amount: number; claimId: string }[] = [];

    const results = await Promise.allSettled(
      Array.from({ length: 4 }, () =>
        earnings.claimReferralEarnings(userId, claimDeps(credits)),
      ),
    );
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(
      credits.reduce((sum, c) => sum + c.amount, 0),
      700,
    );
    const account = await models.NgnAccount.findOne({ userId }).lean<{
      balance: number;
    }>();
    assert.equal(account?.balance, 700);
  });

  test("keeps rewards locked until 24 hours after the friend signed up", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const userId = uid("user");
    await unclaimed(userId, [500], 1 * HOUR);
    await assert.rejects(
      earnings.claimReferralEarnings(userId, claimDeps([])),
      { code: "NOT_CLAIMABLE_YET" },
    );
    assert.equal(
      await models.ReferralReward.countDocuments({ userId, claimId: null }),
      1,
    );
    const now = new Date();
    const summary = await earnings.getReferralEarnings(
      userId,
      now,
      async () => {},
    );
    assert.equal(summary.available, 0);
    assert.equal(summary.locked, 500);
    assert.equal(summary.total, 500);
    const wait = new Date(summary.nextUnlockAt ?? 0).getTime() - now.getTime();
    assert.ok(
      wait > 22 * HOUR && wait <= 23 * HOUR,
      `unlocks in ${wait / HOUR}h`,
    );

    const later = claimDeps([], {
      now: () => new Date(Date.now() + 24 * HOUR),
    });
    assert.equal(
      (await earnings.claimReferralEarnings(userId, later)).amount,
      500,
    );
  });

  test("claims what has unlocked and leaves the rest", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const userId = uid("user");
    await unclaimed(userId, [500]);
    await unclaimed(userId, [200], 2 * HOUR);
    const credits: { userId: string; amount: number; claimId: string }[] = [];
    const claim = await earnings.claimReferralEarnings(
      userId,
      claimDeps(credits),
    );
    assert.equal(claim.amount, 500);
    assert.equal(credits.length, 1);
    const summary = await earnings.getReferralEarnings(
      userId,
      new Date(),
      async () => {},
    );
    assert.deepEqual(
      { ...summary, nextUnlockAt: null },
      {
        total: 700,
        available: 0,
        locked: 200,
        claimed: 500,
        nextUnlockAt: null,
      },
    );
  });

  test("a reward with no referral row waits 24 hours from when it was granted", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const userId = uid("user");
    await models.ReferralReward.create({
      userId,
      referralId: uid("refr"),
      role: "referred",
      amount: 200,
    });
    await assert.rejects(
      earnings.claimReferralEarnings(userId, claimDeps([])),
      { code: "NOT_CLAIMABLE_YET" },
    );
    const later = claimDeps([], {
      now: () => new Date(Date.now() + 25 * HOUR),
    });
    assert.equal(
      (await earnings.claimReferralEarnings(userId, later)).amount,
      200,
    );
  });

  test("keeps the rewards unclaimed when the credit fails", async (t) => {
    if (!connected) return t.skip("no local MongoDB");
    const userId = uid("user");
    await unclaimed(userId, [500]);
    const failing = claimDeps([], {
      creditNaira: async () => {
        throw new Error("ledger down");
      },
    });
    await assert.rejects(
      earnings.claimReferralEarnings(userId, failing),
      /ledger down/,
    );
    assert.equal(
      await models.ReferralReward.countDocuments({ userId, claimId: null }),
      1,
    );
  });
});
