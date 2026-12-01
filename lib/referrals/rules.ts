/**
 * The referral campaign's rules in one place. Safe to import on the client.
 * A referral pays once, to both sides, when the invited user has signed up
 * with the link and passed KYC (plus one qualifying ramp while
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
 * Off: KYC alone completes a referral. To bring the trade step back, set it to
 * `true` here and in jumpa-dashboard's `lib/referrals.ts`; copy and payouts follow it.
 */
export const REQUIRE_FIRST_TRADE: boolean = false;

/** A completed on-ramp or off-ramp of at least $10 in USDC or USDT. */
export const QUALIFYING_TRANSACTION = {
  types: ["ONRAMP", "OFFRAMP"],
  tokens: ["USDC", "USDT"],
  minAmount: 10,
} as const;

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
      title: "They make their first $10 trade",
      body: "They buy or sell at least $10 of USDC or USDT.",
    },
    referred: {
      title: "Make your first $10 trade",
      body: "Buy or sell at least $10 of USDC or USDT.",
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
