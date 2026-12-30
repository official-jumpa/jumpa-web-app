import { z } from "zod";

/** An account number on its own, as the scanner looks it up. */
export const accountNumberQuerySchema = z.object({
  accountNumber: z
    .string({ error: "Account number is required" })
    .transform((v) => v.replace(/\D/g, ""))
    .refine((v) => v.length === 10, {
      message: "Account number must be exactly 10 digits",
    }),
});

/**
 * Validation schema for resolving bank accounts via /api/v1/bank
 */
export const resolveAccountQuerySchema = accountNumberQuerySchema.extend({
  bank: z
    .string({ error: "Bank name or code is required" })
    .trim()
    .min(1, "Bank name or code is required"),
});

export type ResolveAccountQueryInput = z.infer<typeof resolveAccountQuerySchema>;
