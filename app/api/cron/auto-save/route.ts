import { type NextRequest, NextResponse } from "next/server";
import { runDueAutoSaves } from "@/lib/services/auto-save-runner";
import { formatOneLineError } from "@/lib/utils/api-best-practices";

export const dynamic = "force-dynamic";

/**
 * GET or POST /api/cron/auto-save
 *
 * Runs every auto-save rule that is due, once.
 * Mirrors `npm run auto-save` (recommended schedule: every 5 minutes).
 *
 * Auth:
 *  - Authorization: Bearer <CRON_SECRET>
 */
async function handleAutoSave(req: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
      console.error("[AutoSave Cron] CRON_SECRET is not configured");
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
    const summary = await runDueAutoSaves();

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - started,
      ...summary,
    });
  } catch (err) {
    console.error("[AutoSave Cron] Error:", formatOneLineError(err));
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function GET(req: NextRequest) {
  return handleAutoSave(req);
}

export async function POST(req: NextRequest) {
  return handleAutoSave(req);
}
