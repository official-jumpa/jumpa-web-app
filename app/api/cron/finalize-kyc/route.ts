import { type NextRequest, NextResponse } from "next/server";
import { sweepPendingKycVerifications } from "@/lib/functions/kycFunctions";
import { formatOneLineError } from "@/lib/utils/api-best-practices";

/**
 * GET or POST /api/cron/finalize-kyc
 *
 * Runs every 5–10 minutes to finalize pending KYC verifications whose 1-hour
 * cooldown (`resolveAt`) has elapsed (and poll legacy pending records).
 *
 * Auth:
 *  - Authorization: Bearer <CRON_SECRET>
 */
async function handleFinalizeKyc(req: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
      console.error("[KYC Cron] CRON_SECRET is not configured");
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
    const summary = await sweepPendingKycVerifications();

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - started,
      ...summary,
    });
  } catch (err) {
    console.error("[KYC Cron] Error:", formatOneLineError(err));
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function GET(req: NextRequest) {
  return handleFinalizeKyc(req);
}

export async function POST(req: NextRequest) {
  return handleFinalizeKyc(req);
}
