import type { QueryFilter } from "mongoose";
import type { IKYCSchema } from "@/models/KYCSchema";

/** Copy and step definitions for identity verification. Text is the design's. */

export type KycBenefit = {
  id: string;
  title: string;
  description: string;
};

export const KYC_BENEFITS: KycBenefit[] = [
  {
    id: "limits",
    title: "Higher transaction limits",
    description:
      "Unlock higher daily crypto and fiat limits for deposits and payouts",
  },
  {
    id: "accounts",
    title: "Dedicated Naira & Dollar accounts",
    description:
      "Open personal NGN and USD receiving accounts to fund and withdraw directly",
  },
  {
    id: "compliance",
    title: "Bank-grade security & compliance",
    description:
      "Keep your account safe and compliant with CBN and global standards",
  },
];

export type KycTask = "details" | "document" | "selfie";

export const KYC_TASKS: readonly {
  id: KycTask;
  title: string;
  description: string;
}[] = [
  {
    id: "details",
    title: "Personal details",
    description: "Legal name, date of birth, and address",
  },
  {
    id: "document",
    title: "Identity document",
    description: "NIN, Driver’s license, or Passport (front & back)",
  },
  {
    id: "selfie",
    title: "Live selfie",
    description: "Quick on-screen check to confirm it’s really you",
  },
];

export type KycDocument = {
  id: "nin" | "licence" | "passport";
  shortLabel: string;
  label: string;
  /** Heading on the capture screen: "Provide your <shortLabel>". */
  name: string;
  needsBack: boolean;
  placeholder: string;
};

export const KYC_DOCUMENTS: KycDocument[] = [
  {
    id: "nin",
    shortLabel: "NIN",
    label: "National ID (NIN)",
    name: "National ID Card",
    needsBack: true,
    placeholder: "123 456 78901",
  },
  {
    id: "licence",
    shortLabel: "Driver’s license",
    label: "Driver’s license",
    name: "Driver’s license",
    needsBack: true,
    placeholder: "e.g. ABC12345678",
  },
  {
    id: "passport",
    shortLabel: "Passport",
    label: "International passport",
    name: "Passport",
    needsBack: false,
    placeholder: "e.g. A01234567",
  },
];

type KycVerdictFields = Pick<IKYCSchema, "isCompleted" | "status" | "stage">;

/** The one rule for "KYC passed"; `KYC_VERIFIED_FILTER` is the same rule as a Mongo query. */
export function isKycRecordVerified(
  record: Partial<KycVerdictFields> | null | undefined,
): boolean {
  if (!record) return false;
  return Boolean(
    record.isCompleted ||
      record.status === "approved" ||
      record.status === "verified" ||
      record.stage === "completed",
  );
}

export const KYC_VERIFIED_FILTER = {
  $or: [
    { isCompleted: true },
    { status: "approved" },
    { status: "verified" },
    { stage: "completed" },
  ],
} satisfies QueryFilter<IKYCSchema>;
