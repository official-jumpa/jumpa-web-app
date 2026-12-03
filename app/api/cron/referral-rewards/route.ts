import { type NextRequest, NextResponse } from "next/server";
import { sweepReferrals } from "@/lib/referrals/progress";
import { formatOneLineError } from "@/lib/utils/api-best-practices";

export const dynamic = "force-dynamic";

/**
 * GET or POST /api/cron/referral-rewards
 *
 * Pays every referral that has met the rules but was missed by live hooks.
 * Mirrors `npm run referral-rewards` (recommended schedule: every 10 minutes).
 *
 * Auth:
 *  - Authorization: Bearer <CRON_SECRET>
 */
async function handleReferralRewards(req: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
      console.error("[ReferralRewards Cron] CRON_SECRET is not configured");
      return NextResponse.json(
        { success: false, error: "Cron authentication is unavailable" },
        { status: 503 },
      );
    }

    const authHeader = req.headers.get("authorization");
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const started = Date.now();
    const summary = await sweepReferrals();

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - started,
      ...summary,
    });
  } catch (err) {
    console.error("[ReferralRewards Cron] Error:", formatOneLineError(err));
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function GET(req: NextRequest) {
  return handleReferralRewards(req);
}

export async function POST(req: NextRequest) {
  return handleReferralRewards(req);
}
