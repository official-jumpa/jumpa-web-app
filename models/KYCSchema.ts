import type mongoose from "mongoose";
import { model, models, Schema } from "mongoose";
import { generateId } from "@/lib/schema-ids";

export type KycStatus =
  | "not_started"
  | "in_progress"
  | "pending"
  | "approved"
  | "verified"
  | "rejected"
  | "failed";

export type KycStage =
  | "intro"
  | "tasks"
  | "details"
  | "doc-select"
  | "document"
  | "selfie"
  | "verifying"
  | "completed"
  | "failed";

export type KycIdType = "nin" | "licence" | "passport";

/** Step 1 user-submitted personal details (stored separately from provider biodata). */
export interface IKycSubmittedDetails {
  firstName?: string | null;
  lastName?: string | null;
  dateOfBirth?: string | null;
  address?: {
    street?: string | null;
    city?: string | null;
    state?: string | null;
    postalCode?: string | null;
  };
}

export interface IKycDetails {
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
  dateOfBirth?: string | null;
  gender?: "m" | "f" | "other" | string | null;
  phone?: string | null;
  address?: {
    street?: string | null;
    city?: string | null;
    state?: string | null;
    postalCode?: string | null;
    country?: string | null;
  };
  nationality?: string | null;
  photoUrl?: string | null; // Official government photo returned by verification
  dataMatch?: boolean;
  facialMatchConfidence?: number | null;
}

export interface IKycLiveness {
  challengeId?: string | null;
  turnDirection?: "left" | "right" | null;
  challengeIssuedAt?: Date | null;
  challengeExpiresAt?: Date | null;
  passed?: boolean;
  confidence?: number | null;
  spoofSignals?: string[];
  reason?: string | null;
  selfieMediaId?: string | null;
  checkedAt?: Date | null;
}

export interface IKycPendingOutcome {
  status: "approved" | "failed";
  details?: IKycDetails | null;
  rejectionReason?: string | null;
  rawResponse?: Record<string, unknown> | null;
  decidedAt: Date;
}

export interface IKYCSchema {
  _id: string;
  userId: string;

  // Completion indicator & high-level status
  isCompleted: boolean;
  status: KycStatus;

  // Flow Stage Tracking
  stage: KycStage;
  currentStep: number;
  stepsCompleted: {
    personalDetails: boolean;
    document: boolean;
    selfie: boolean;
    verification: boolean;
  };

  // User-submitted Step 1 details (never overwritten by provider biodata)
  submittedDetails?: IKycSubmittedDetails | null;

  // Uploaded Document & Media Details
  idType?: KycIdType | null;
  idNumber?: string | null;
  docMediaId?: string | null;
  docBackMediaId?: string | null;
  selfieMediaId?: string | null;
  docPhotoUrl?: string | null;
  docBackPhotoUrl?: string | null;
  selfiePhotoUrl?: string | null;

  // Extracted/Verified Details once KYC is completed
  details?: IKycDetails | null;

  // Provider & Audit Information
  provider: string; // e.g. "toden"
  verificationId?: string | null;
  attemptCount?: number;
  rejectionReason?: string | null;
  rawResponse?: Record<string, unknown> | null;
  submittedAt?: Date | null;
  completedAt?: Date | null;
  /** Timestamp after which a pending verification can resolve to approved/failed. */
  resolveAt?: Date | null;
  /** Staged provider verdict held until `resolveAt`; never exposed to clients. */
  pendingOutcome?: IKycPendingOutcome | null;
  /** Server-side challenge & AI vision liveness audit record. */
  liveness?: IKycLiveness | null;

  createdAt: Date;
  updatedAt: Date;
}

const KycSchema = new Schema<IKYCSchema>(
  {
    _id: { type: String, default: () => generateId("kyc") },
    userId: { type: String, required: true, unique: true, index: true },

    // Completion indicator & high-level status
    isCompleted: { type: Boolean, required: true, default: false, index: true },
    status: {
      type: String,
      enum: [
        "not_started",
        "in_progress",
        "pending",
        "approved",
        "verified",
        "rejected",
        "failed",
      ],
      default: "not_started",
      index: true,
    },

    // Flow Stage Tracking
    stage: {
      type: String,
      enum: [
        "intro",
        "tasks",
        "details",
        "doc-select",
        "document",
        "selfie",
        "verifying",
        "completed",
        "failed",
      ],
      default: "intro",
    },
    currentStep: { type: Number, default: 1 },
    stepsCompleted: {
      personalDetails: { type: Boolean, default: false },
      document: { type: Boolean, default: false },
      selfie: { type: Boolean, default: false },
      verification: { type: Boolean, default: false },
    },

    // User-submitted Step 1 details (no country field — country is captured at sign-up)
    submittedDetails: {
      firstName: { type: String, default: null },
      lastName: { type: String, default: null },
      dateOfBirth: { type: String, default: null },
      address: {
        street: { type: String, default: null },
        city: { type: String, default: null },
        state: { type: String, default: null },
        postalCode: { type: String, default: null },
      },
    },

    // Uploaded Document & Media Details
    idType: {
      type: String,
      enum: ["nin", "licence", "passport", null],
      default: null,
    },
    idNumber: { type: String, default: null },
    docMediaId: { type: String, default: null },
    docBackMediaId: { type: String, default: null },
    selfieMediaId: { type: String, default: null },
    docPhotoUrl: { type: String, default: null },
    docBackPhotoUrl: { type: String, default: null },
    selfiePhotoUrl: { type: String, default: null },

    // Extracted/Verified Details once KYC is completed
    details: {
      firstName: { type: String, default: null },
      middleName: { type: String, default: null },
      lastName: { type: String, default: null },
      fullName: { type: String, default: null },
      dateOfBirth: { type: String, default: null },
      gender: { type: String, default: null },
      phone: { type: String, default: null },
      address: {
        street: { type: String, default: null },
        city: { type: String, default: null },
        state: { type: String, default: null },
        postalCode: { type: String, default: null },
        country: { type: String, default: null },
      },
      nationality: { type: String, default: null },
      photoUrl: { type: String, default: null },
      dataMatch: { type: Boolean, default: false },
      facialMatchConfidence: { type: Number, default: null },
    },

    // Provider & Audit Information
    provider: { type: String, default: "toden" },
    verificationId: { type: String, default: null },
    attemptCount: { type: Number, default: 0 },
    rejectionReason: { type: String, default: null },
    rawResponse: { type: Schema.Types.Mixed, default: null },
    submittedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    resolveAt: { type: Date, default: null },
    pendingOutcome: {
      type: {
        status: { type: String, enum: ["approved", "failed"], required: true },
        details: { type: Schema.Types.Mixed, default: null },
        rejectionReason: { type: String, default: null },
        rawResponse: { type: Schema.Types.Mixed, default: null },
        decidedAt: { type: Date, required: true },
      },
      default: null,
      _id: false,
    },
    liveness: {
      type: {
        challengeId: { type: String, default: null },
        turnDirection: { type: String, enum: ["left", "right", null], default: null },
        challengeIssuedAt: { type: Date, default: null },
        challengeExpiresAt: { type: Date, default: null },
        passed: { type: Boolean, default: false },
        confidence: { type: Number, default: null },
        spoofSignals: { type: [String], default: [] },
        reason: { type: String, default: null },
        selfieMediaId: { type: String, default: null },
        checkedAt: { type: Date, default: null },
      },
      default: null,
      _id: false,
    },
  },
  { timestamps: true, _id: false, collection: "kyc" },
);

KycSchema.index({ userId: 1, isCompleted: 1 });
KycSchema.index({ status: 1, stage: 1 });
KycSchema.index({ status: 1, resolveAt: 1 });
KycSchema.index({ "details.dateOfBirth": 1 }, { sparse: true });

export const KYCSchema =
  (models.KYCSchema as mongoose.Model<IKYCSchema>) ??
  model<IKYCSchema>("KYCSchema", KycSchema);
