import { z } from "zod";
import { PROMO_AD_ACTIONS } from "@/models/PromoAdEvent";

export const adEventSchema = z.object({
  adId: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9_]+$/, "Invalid ad id"),
  action: z.enum(PROMO_AD_ACTIONS),
  /** Internal paths only, so the field can't be used to store arbitrary URLs. */
  ctaHref: z
    .string()
    .trim()
    .max(200)
    .regex(/^\/(?!\/)/, "ctaHref must be an internal path")
    .optional()
    .nullable(),
  sessionId: z.string().trim().max(64).optional().nullable(),
  placement: z.string().trim().max(40).optional(),
});

export type AdEventInput = z.infer<typeof adEventSchema>;
