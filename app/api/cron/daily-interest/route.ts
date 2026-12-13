import { type NextRequest, NextResponse } from "next/server";
import { processDailySavingsInterest } from "@/lib/services/savings-interest";

function formatCronTimestamp(date: Date = new Date()): string {
  return `${date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
    timeZone: "UTC",
  })} UTC`;
}

function formatDuration(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${ms}ms`;
}

/**
 * Daily cron endpoint to process midnight savings interest.
 */
async function handleInterestCron(req: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
      console.error("CRON_SECRET is missing");
      return NextResponse.json(
        { success: false, error: "Cron authentication failed" },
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
    const result = await processDailySavingsInterest();
    const durationMs = Date.now() - started;
    return NextResponse.json({
      success: true,
      timestamp: formatCronTimestamp(),
      duration: formatDuration(durationMs),
      durationMs,
      ...result,
    });
  } catch (err: unknown) {
    const errorMsg =
      err instanceof Error ? err.message : "Failed to process savings interest";
    console.error("[SAVINGS CRON] Error:", err);
    return NextResponse.json({ error: errorMsg }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return handleInterestCron(req);
}

export async function POST(req: NextRequest) {
  return handleInterestCron(req);
}
