import mongoose, { type Model, Schema } from "mongoose";
import { generateId } from "@/lib/schema-ids";

export const PROMO_AD_ACTIONS = ["impression", "cta_click", "dismiss"] as const;
export type PromoAdAction = (typeof PROMO_AD_ACTIONS)[number];

export interface IPromoAdEvent {
  _id: string;
  userId: string;
  /** Ad slug: "profile_limits", "savings", "refer", "reward", or a future campaign. */
  adId: string;
  action: PromoAdAction;
  /** Where the CTA led; only set on `cta_click`. */
  ctaHref?: string | null;
  /** Auth session id, so an impression can be matched to its click or dismiss. */
  sessionId?: string | null;
  /** Surface the ad ran on, for when ads appear outside the Home modal. */
  placement: string;
  createdAt: Date;
}

const PromoAdEventSchema = new Schema<IPromoAdEvent>(
  {
    _id: { type: String, default: () => generateId("ads") },
    userId: { type: String, required: true },
    adId: { type: String, required: true },
    action: { type: String, enum: PROMO_AD_ACTIONS, required: true },
    ctaHref: { type: String, default: null },
    sessionId: { type: String, default: null },
    placement: { type: String, default: "home_modal" },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    _id: false,
    collection: "promo_ad_events",
  },
);

// CTR and skip rate per ad over a date range.
PromoAdEventSchema.index({ adId: 1, action: 1, createdAt: -1 });
// One user's history with an ad.
PromoAdEventSchema.index({ userId: 1, adId: 1, createdAt: -1 });

export const PromoAdEvent: Model<IPromoAdEvent> =
  mongoose.models.PromoAdEvent ||
  mongoose.model<IPromoAdEvent>("PromoAdEvent", PromoAdEventSchema);
