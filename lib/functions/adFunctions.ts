import { connectDB } from "@/lib/db";
import type { AdEventInput } from "@/lib/validations/ads.validation";
import { PromoAdEvent } from "@/models/PromoAdEvent";

/** Mongo's duplicate-key error code. */
const DUPLICATE_KEY = 11000;

/**
 * Stores one ad interaction for a user. Ad IDs are short, so a duplicate-key
 * collision is retried once with a fresh ID instead of dropping the event.
 */
export async function recordAdEvent(
  userId: string,
  input: AdEventInput,
): Promise<void> {
  await connectDB();

  const doc = {
    userId,
    adId: input.adId,
    action: input.action,
    ctaHref: input.action === "cta_click" ? (input.ctaHref ?? null) : null,
    sessionId: input.sessionId ?? null,
    placement: input.placement ?? "home_modal",
  };

  try {
    await PromoAdEvent.create(doc);
  } catch (error) {
    if ((error as { code?: number }).code !== DUPLICATE_KEY) throw error;
    await PromoAdEvent.create(doc);
  }
}
