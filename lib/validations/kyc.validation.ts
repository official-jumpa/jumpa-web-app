import { z } from "zod";

export const kycVerifySchema = z
  .object({
    idType: z.enum(["nin", "licence", "passport"]),
    idNumber: z
      .string()
      .min(1, "Document or identification number is required")
      .trim(),
    docMediaId: z.string().optional().nullable(),
    docBackMediaId: z.string().optional().nullable(),
    selfieMediaId: z.string().min(1, "Selfie photo is required"),
    userData: z
      .object({
        firstName: z.string().optional(),
        lastName: z.string().optional(),
      })
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.idType !== "nin" && !data.docMediaId) {
      ctx.addIssue({
        code: "custom",
        path: ["docMediaId"],
        message:
          "Document photo is required for Driver's License and Passport verification",
      });
    }
  });

export const kycDetailsSchema = z.object({
  firstName: z.string().trim().min(1, "Enter your legal first name").max(80),
  lastName: z.string().trim().min(1, "Enter your legal last name").max(80),
  dateOfBirth: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date of birth"),
  street: z.string().trim().min(2, "Enter your street address").max(200),
  city: z.string().trim().min(1, "Enter your city").max(100),
  state: z.string().trim().min(1, "Enter your state").max(100),
  postalCode: z
    .string()
    .trim()
    .min(2, "Enter your postal or ZIP code")
    .max(20),
});

export type KycDetailsInput = z.infer<typeof kycDetailsSchema>;

/**
 * Backfill for a verified user: any field may be absent because locked fields
 * are never written. The route still requires every *editable* field.
 */
export const kycBackfillSchema = kycDetailsSchema.partial();

export const kycStageSchema = z.object({
  stage: z.enum([
    "intro",
    "tasks",
    "details",
    "doc-select",
    "document",
    "selfie",
    "verifying",
    "completed",
    "failed",
  ]),
  currentStep: z.number().int().min(1).max(6).optional(),
});

export type KycVerifyInput = z.infer<typeof kycVerifySchema>;
export type KycStageInput = z.infer<typeof kycStageSchema>;

export const verifyPhoneActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("send"),
    phone: z.string().trim().min(7, "Please enter your phone number").max(20),
  }),
  z.object({
    action: z.literal("verify"),
    phone: z.string().trim().min(7, "Phone number is required").max(20),
    code: z.string().trim().min(4, "Verification code is required").max(10),
    challengeId: z.string().trim().min(1, "Challenge ID is required"),
  }),
  z.object({
    action: z.literal("skip"),
    phone: z.string().trim().max(20).optional().nullable(),
  }),
  z.object({
    action: z.literal("reset-skip"),
  }),
]);

export type VerifyPhoneActionInput = z.infer<typeof verifyPhoneActionSchema>;

