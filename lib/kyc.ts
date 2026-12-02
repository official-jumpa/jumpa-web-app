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
    title: "Higher Transaction Limits",
    description:
      "Unlock unlimited daily crypto and fiat transaction volumes for deposits and payouts.",
  },
  {
    id: "accounts",
    title: "Dedicated Naira & Dollar Accounts",
    description:
      "Open dedicated Nigerian virtual accounts (NGN) and US Dollar receiving accounts to manage your money.",
  },
  {
    id: "compliance",
    title: "Bank-Grade Compliance & Security",
    description:
      "Keep your account safe and compliant with CBN and international regulatory standards.",
  },
];

export type KycTask = "document" | "selfie";

export const KYC_TASKS: readonly {
  id: KycTask;
  title: string;
  description: string;
}[] = [
  {
    id: "document",
    title: "Upload your ID & ID Number",
    description:
      "Enter your NIN, Driver's License, or Passport number and upload a clear photo of it.",
  },
  {
    id: "selfie",
    title: "Record a Short Liveness Video",
    description:
      "Follow a quick on-screen gesture check to confirm you're really there.",
  },
];

export type KycDocument = {
  id: string;
  label: string;
  /** Heading on the capture screen: "Upload a Picture of your <name>". */
  name: string;
};

export const KYC_DOCUMENTS: KycDocument[] = [
  { id: "nin", label: "National ID/ NIN", name: "National ID Card" },
  { id: "passport", label: "Passport", name: "Passport" },
  { id: "licence", label: "Drivers Licence", name: "Drivers Licence" },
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
      record.stage === "completed",
  );
}

export const KYC_VERIFIED_FILTER = {
  $or: [{ isCompleted: true }, { status: "approved" }, { stage: "completed" }],
} satisfies QueryFilter<IKYCSchema>;
