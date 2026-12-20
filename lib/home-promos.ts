import { connectDB } from "@/lib/db";
import { hasMissingPersonalDetails } from "@/lib/kyc";
import {
  campaignStatus,
  getCampaignWindow,
  isInCampaign,
} from "@/lib/referrals/campaign";
import type { IKYCSchema } from "@/models/KYCSchema";
import { type IReferral, Referral } from "@/models/Referral";

/** The pop-ups Home can raise when the app opens. */
export type HomePromo = "savings" | "refer" | "reward" | "profile_limits";

/**
 * Which pop-ups this user qualifies for. Anyone with incomplete personal
 * details gets only the daily-limit nudge. Everyone else: Savings always; the
 * referral two only while the campaign is live, and "reward" only for a friend
 * who can still earn.
 */
export async function getHomePromos(
  userId: string,
  kyc?: Pick<IKYCSchema, "submittedDetails" | "details"> | null,
): Promise<HomePromo[]> {
  if (hasMissingPersonalDetails(kyc)) return ["profile_limits"];

  const window = getCampaignWindow();
  if (campaignStatus(window, new Date()) !== "live") return ["savings"];

  await connectDB();
  const own = await Referral.findOne(
    { referredUserId: userId },
    "status createdAt",
  ).lean<Pick<IReferral, "status" | "createdAt">>();
  const canStillEarn =
    own !== null &&
    (own.status === "joined" || own.status === "kyc_verified") &&
    isInCampaign(window, own.createdAt);

  return canStillEarn ? ["savings", "refer", "reward"] : ["savings", "refer"];
}
