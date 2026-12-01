/**
 * The referral campaign's rules in one place. Safe to import on the client.
 * A referral pays once, to both sides, when the invited user has signed up
 * with the link and passed KYC (plus one qualifying deposit or trade while
 * `REQUIRE_FIRST_TRADE` is on).
 */

/** Whole naira per successful referral. */
export const REFERRAL_REWARD_NGN = {
  referrer: 500,
  referred: 200,
} as const;

/** Both sides' rewards can be claimed this long after the friend signed up. */
export const CLAIM_DELAY_HOURS = 24;

/** When a referral's rewards can be claimed. */
export function rewardClaimableAt(signedUpAt: Date | string): Date {
  return new Date(
    new Date(signedUpAt).getTime() + CLAIM_DELAY_HOURS * 3_600_000,
  );
}

/** "2 Dec, 5:59 pm" in Nigerian time. */
export function formatClaimTime(at: Date | string): string {
  return new Date(at).toLocaleString("en-GB", {
    timeZone: "Africa/Lagos",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

/**
 * On: after KYC the friend must also make a first deposit or trade
 * (`QUALIFYING_TRANSACTION`). Keep it, and the amounts, in step with
 * jumpa-dashboard's `lib/referrals.ts`; copy and payouts follow it.
 */
export const REQUIRE_FIRST_TRADE: boolean = true;

/**
 * The friend's first move that completes a referral, any one of: a USDC/USDT
 * on- or off-ramp, USDC/USDT received from a wallet outside Jumpa, or Naira
 * paid in by bank transfer. Money from another Jumpa account never counts.
 */
export const QUALIFYING_TRANSACTION = {
  tradeTypes: ["ONRAMP", "OFFRAMP"],
  tokens: ["USDC", "USDT"],
  /** Minimum for a ramp or a USDC/USDT deposit. */
  minUsd: 5,
  /** Minimum bank deposit: a fixed figure just above $5, so the copy can name it. */
  minNgn: 7_500,
} as const;

const MIN_USD = `$${QUALIFYING_TRANSACTION.minUsd}`;
const MIN_NGN = `₦${QUALIFYING_TRANSACTION.minNgn.toLocaleString("en-NG")}`;
const TOKENS = QUALIFYING_TRANSACTION.tokens.join(" or ");
/** "₦7,500 or $5 of USDC or USDT, or buy or sell $5 of USDC or USDT" */
const RULE_TAIL = `${MIN_NGN} or ${MIN_USD} of ${TOKENS}, or buy or sell ${MIN_USD} of ${TOKENS}`;

/** "$5", the step's headline amount. */
export const QUALIFYING_AMOUNT_LABEL = MIN_USD;

/** The step in one sentence, addressed to the friend. */
export const QUALIFYING_RULE = `Deposit ${RULE_TAIL}.`;

/** The same sentence about the friend, for the inviter and the landing page. */
export const QUALIFYING_RULE_THEM = `They deposit ${RULE_TAIL}.`;

export type ReferralStep = "signed_up" | "kyc" | "transaction";

/** Who is reading the steps: the inviter, or the friend who joined. */
export type ReferralPerspective = "referrer" | "referred";

type StepCopy = { title: string; body: string };

type StepEntry = { id: ReferralStep } & Record<ReferralPerspective, StepCopy>;

/** Copy for every step, in order, from each side. */
const ALL_REFERRAL_STEPS: readonly StepEntry[] = [
  {
    id: "signed_up",
    referrer: {
      title: "Your friend signs up",
      body: "They create a Jumpa account with your link or code.",
    },
    referred: {
      title: "Sign up with an invite",
      body: "You joined with a friend's link or code.",
    },
  },
  {
    id: "kyc",
    referrer: {
      title: "They verify phone & identity",
      body: "They verify their phone number and complete KYC in the app.",
    },
    referred: {
      title: "Verify your phone & identity",
      body: "Verify your phone number and complete KYC in the app.",
    },
  },
  {
    id: "transaction",
    referrer: {
      title: `They deposit or trade ${MIN_USD}`,
      body: QUALIFYING_RULE_THEM,
    },
    referred: {
      title: `Deposit or trade ${MIN_USD}`,
      body: QUALIFYING_RULE,
    },
  },
];

/** The steps a friend completes, in order. */
export const REFERRAL_STEPS: readonly StepEntry[] = REQUIRE_FIRST_TRADE
  ? ALL_REFERRAL_STEPS
  : ALL_REFERRAL_STEPS.filter((step) => step.id !== "transaction");

/** "₦500" — rewards are whole naira. */
export function formatRewardNaira(amount: number): string {
  return `₦${Math.round(amount).toLocaleString("en-NG")}`;
}

/** Only the code's own characters, so a pasted link or stray symbol can't reach a query. */
export function normalizeReferralCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toUpperCase();
  return /^[A-Z0-9-]{3,32}$/.test(code) ? code : null;
}

/** A claim's id (`rclm_…`) is the txHash of the Naira deposit it creates. */
export function isReferralClaimReference(
  txHash: string | null | undefined,
): boolean {
  return typeof txHash === "string" && txHash.startsWith("rclm_");
}
