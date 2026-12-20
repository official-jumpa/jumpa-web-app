import { type NextRequest, NextResponse } from "next/server";
import { recordAdEvent } from "@/lib/functions/adFunctions";
import { requireAuth } from "@/lib/functions/permissionFunctions";
import { adEventSchema } from "@/lib/validations/ads.validation";
import { formatZodError } from "@/lib/validations/validation-helper";

/**
 * POST /api/v1/ads
 * Records an ad impression, CTA click or dismissal for the signed-in user.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth({
      rateLimit: { tier: "medium", action: "ad_event" },
    });
    if (!auth.ok) return auth.response;

    const body = await req.json().catch(() => ({}));
    const parsed = adEventSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(formatZodError(parsed.error), { status: 400 });
    }

    await recordAdEvent(auth.userId, parsed.data);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    // Analytics must never surface as a user-facing failure.
    console.warn("[ads] failed to record event:", error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
