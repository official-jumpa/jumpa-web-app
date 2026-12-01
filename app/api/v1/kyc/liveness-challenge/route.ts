import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { requireAuth } from "@/lib/functions/permissionFunctions";
import { generateId } from "@/lib/schema-ids";
import { formatOneLineError } from "@/lib/utils/api-best-practices";
import { KYCSchema } from "@/models/KYCSchema";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes

/**
 * GET /api/v1/kyc/liveness-challenge
 *
 * Issues a short-lived, randomized liveness challenge (`turnDirection`: left | right)
 * bound to the authenticated user's KYC record so pre-recorded videos cannot be replayed.
 */
export async function GET() {
  try {
    const auth = await requireAuth({
      rateLimit: { tier: "medium", action: "kyc_liveness_challenge" },
    });
    if (!auth.ok) return auth.response;

    await connectDB();

    const now = new Date();
    const expiresAt = new Date(now.getTime() + CHALLENGE_TTL_MS);
    const challengeId = generateId("vrfy");
    const turnDirection: "left" | "right" = Math.random() < 0.5 ? "left" : "right";

    await KYCSchema.findOneAndUpdate(
      { userId: auth.userId },
      {
        $set: {
          liveness: {
            challengeId,
            turnDirection,
            challengeIssuedAt: now,
            challengeExpiresAt: expiresAt,
            passed: false,
            confidence: null,
            spoofSignals: [],
            reason: null,
            selfieMediaId: null,
            checkedAt: null,
          },
        },
        $setOnInsert: {
          userId: auth.userId,
          status: "in_progress",
          isCompleted: false,
        },
      },
      { upsert: true },
    );

    return NextResponse.json({
      success: true,
      challengeId,
      turnDirection,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (err) {
    console.error(`[KYC Challenge] Error: ${formatOneLineError(err)}`);
    return NextResponse.json(
      { error: "Unable to start liveness check. Please try again." },
      { status: 500 },
    );
  }
}
