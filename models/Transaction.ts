import mongoose, { Schema, Model } from "mongoose";
import type { TransactionAuditContext } from "@/lib/audit/request-context";
import { generateId } from "@/lib/schema-ids";

export interface ITransaction {
  _id: string;
  userId: string;
  walletId?: string;
  sessionId?: string;
  messageId?: string;

  type:
  | "TRANSFER"
  | "SWAP"
  | "ONRAMP"
  | "OFFRAMP"
  | "DEPOSIT"
  | "WITHDRAW"
  | "FAUCET"
  | "SAVINGS_DEPOSIT"
  | "SAVINGS_WITHDRAW"
  | "BRIDGE"
  | "AIRTIME"
  | "DATA";
  status: "PENDING" | "CONFIRMED" | "FAILED" | "CANCELLED" | "SIMULATED";

  chain?: "stellar" | "solana" | "base" | "eth" | "ethereum" | "tron" | "fiat";
  network?: "mainnet" | "testnet";
  carrier?: "mtn" | "airtel" | "glo" | "9mobile" | string;

  // Transfer, Faucet & Bank Details
  fromAddress?: string;
  toAddress?: string;
  amount: string;
  amountInUsd?: number | null;
  token: string;
  memo?: string;

  // Bank Details (if type === "DEPOSIT" | "WITHDRAW")
  bankDetails?: {
    bankName?: string;
    accountNumber?: string;
    accountName?: string;
    bankCode?: string;
    reference?: string;
    senderName?: string;
    senderAccountNumber?: string;
    senderBank?: string;
  };

  // Swap Details (if type === "SWAP")
  swapDetails?: {
    fromToken: string;
    toToken: string;
    fromAmount: string;
    toAmount: string;
    slippage?: number;
    protocol?: string;
  };

  // Fiat Ramp Details (if type === "ONRAMP" | "OFFRAMP")
  rampDetails?: {
    provider:
      | "switch"
      | "moneygram"
      | "mercuryo"
      | "centiiv"
      | "anclap"
      | "testanchor"
      | "sep24";
    fiatCurrency: string;
    fiatAmount: number;
    reference?: string;
    bankDetails?: {
      bankName?: string;
      accountNumber?: string;
      accountName?: string;
      bankCode?: string;
    };
    fulfillmentAction?: "CUSTOM_ONRAMP" | string;
    targetToken?: string;
    expectedUsdc?: string;
    treasuryAddress?: string;
    settlementStatus?: "PENDING" | "SETTLING" | "COMPLETED" | "RETRY_PENDING" | "FAILED" | string;
    settlementStartedAt?: Date;
    inboundConfirmedTxHash?: string;
    relayTxHash?: string;
    settledAt?: Date;
    lastSettlementError?: string;
    // SEP-24 Hosted Anchor fields
    sep24TransactionId?: string;
    sep24InteractiveUrl?: string;
    anchorDomain?: string;
    anchorStatus?: string;
    withdrawAnchorAccount?: string;
    withdrawMemo?: string;
    withdrawMemoType?: string;
    moreInfoUrl?: string;
  };

  // Savings Details (if type === "SAVINGS_DEPOSIT" | "SAVINGS_WITHDRAW")
  savingsDetails?: {
    planId?: string;
    vaultAddress?: string;
    shares?: string;
    penaltyFee?: string;
    yieldTxHash?: string;
  };

  // Bridge Details (if type === "BRIDGE")
  bridgeDetails?: {
    provider: string;
    fromChain: string;
    toChain: string;
    fromToken: string;
    toToken: string;
    fromAmount: string;
    toAmount: string;
    fee: string;
    relayerFee?: string;
    /** The destination-chain mint that delivered the funds. */
    mintTxHash?: string;
    mintExplorerUrl?: string;
  };

  // On-Chain Execution & Accounting
  txHash?: string;
  /** Transaction ID assigned by an external 3rd-party provider (e.g. Aella, Switch, Centiiv). */
  providerTxId?: string | null;
  explorerUrl?: string;
  feePaid?: string;
  errorMessage?: string;
  executedAt?: Date;

  // Set once a failed naira withdrawal is credited back; `refundedBy` is "system" or the operator.
  refundedAt?: Date | null;
  refundedBy?: string | null;
  bankVerification?: {
    provider?: "aella" | string;
    status: string;
    settlementStatus?: string | null;
    reversedFlag?: number;
    sessionId?: string | null;
    channel?: string | null;
    bankTransactionId?: number | null;
    lastCheckedAt: Date;
    verifiedSettledAt?: Date | null;
  };

  // Immutable Request, Device & Geolocation Audit Proof
  audit?: TransactionAuditContext;

  // Email Notification Tracking
  emailSent?: boolean;
  emailSentAt?: Date | null;
  emailSkippedReason?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const TransactionSchema = new Schema<ITransaction>(
  {
    _id: { type: String, default: () => generateId("tx") },
    userId: { type: String, required: true, index: true },
    walletId: { type: String, default: null },
    sessionId: { type: String, default: null },
    messageId: { type: String, default: null },

    type: {
      type: String,
      enum: [
        "TRANSFER",
        "SWAP",
        "ONRAMP",
        "OFFRAMP",
        "DEPOSIT",
        "WITHDRAW",
        "FAUCET",
        "SAVINGS_DEPOSIT",
        "SAVINGS_WITHDRAW",
        "BRIDGE",
        "AIRTIME",
        "DATA",
      ],
      required: true,
    },
    status: {
      type: String,
      enum: ["PENDING", "CONFIRMED", "FAILED", "CANCELLED", "SIMULATED"],
      default: "PENDING",
      required: true,
    },

    chain: {
      type: String,
      enum: ["stellar", "solana", "base", "eth", "ethereum", "tron", "fiat"],
      default: null,
    },
    network: {
      type: String,
      enum: ["mainnet", "testnet"],
      default: null,
    },
    carrier: { type: String, default: null },

    fromAddress: { type: String, default: null, required: false },
    toAddress: { type: String, default: null, required: false },
    amount: { type: String, required: true },
    amountInUsd: { type: Number, default: null },
    token: { type: String, required: true },
    memo: { type: String, default: null },

    bankDetails: {
      bankName: { type: String },
      accountNumber: { type: String },
      accountName: { type: String },
      bankCode: { type: String },
      reference: { type: String },
      senderName: { type: String },
      senderAccountNumber: { type: String },
      senderBank: { type: String },
    },

    swapDetails: {
      fromToken: { type: String },
      toToken: { type: String },
      fromAmount: { type: String },
      toAmount: { type: String },
      slippage: { type: Number },
      protocol: { type: String },
    },

    rampDetails: {
      provider: { type: String },
      fiatCurrency: { type: String },
      fiatAmount: { type: Number },
      reference: { type: String },
      bankDetails: {
        bankName: { type: String },
        accountNumber: { type: String },
        accountName: { type: String },
        bankCode: { type: String },
      },
      fulfillmentAction: { type: String },
      targetToken: { type: String },
      expectedUsdc: { type: String },
      treasuryAddress: { type: String },
      settlementStatus: { type: String },
      settlementStartedAt: { type: Date },
      inboundConfirmedTxHash: { type: String },
      relayTxHash: { type: String },
      settledAt: { type: Date },
      lastSettlementError: { type: String },
      sep24TransactionId: { type: String },
      sep24InteractiveUrl: { type: String },
      anchorDomain: { type: String },
      anchorStatus: { type: String },
      withdrawAnchorAccount: { type: String },
      withdrawMemo: { type: String },
      withdrawMemoType: { type: String },
      moreInfoUrl: { type: String },
    },

    // `planId` lets the resolver credit a deposit that confirms after its send timed out.
    savingsDetails: {
      planId: { type: String },
      vaultAddress: { type: String },
      shares: { type: String },
      penaltyFee: { type: String },
      yieldTxHash: { type: String },
    },

    bridgeDetails: {
      provider: { type: String },
      fromChain: { type: String },
      toChain: { type: String },
      fromToken: { type: String },
      toToken: { type: String },
      fromAmount: { type: String },
      toAmount: { type: String },
      fee: { type: String },
      relayerFee: { type: String },
      mintTxHash: { type: String },
      mintExplorerUrl: { type: String },
    },

    txHash: { type: String, default: null },
    providerTxId: { type: String, default: null },
    explorerUrl: { type: String, default: null },
    feePaid: { type: String, default: null },
    errorMessage: { type: String, default: null },
    executedAt: { type: Date, default: null },
    refundedAt: { type: Date, default: null },
    refundedBy: { type: String, default: null },
    bankVerification: {
      provider: { type: String, default: null },
      status: { type: String, default: null },
      settlementStatus: { type: String, default: null },
      reversedFlag: { type: Number, default: 0 },
      sessionId: { type: String, default: null },
      channel: { type: String, default: null },
      bankTransactionId: { type: Number, default: null },
      lastCheckedAt: { type: Date, default: null },
      verifiedSettledAt: { type: Date, default: null, index: true },
    },

    // Immutable Request, Device & Geolocation Audit Proof
    audit: {
      _id: false,
      source: { type: String, enum: ["user_request", "system"], default: null },
      systemOrigin: { type: String, default: null },
      sessionId: { type: String, default: null },
      ip: { type: String, default: null },
      location: {
        _id: false,
        city: { type: String, default: null },
        region: { type: String, default: null },
        country: { type: String, default: null },
        countryCode: { type: String, default: null },
        latitude: { type: Number, default: null },
        longitude: { type: Number, default: null },
        label: { type: String, default: null },
        provider: { type: String, default: null },
        gps: {
          _id: false,
          latitude: { type: Number, default: null },
          longitude: { type: Number, default: null },
          accuracyMeters: { type: Number, default: null },
          capturedAt: { type: Date, default: null },
        },
      },
      device: {
        _id: false,
        id: { type: String, default: null },
        label: { type: String, default: null },
        type: { type: String, default: null },
        os: { type: String, default: null },
        browser: { type: String, default: null },
        userAgent: { type: String, default: null },
        timezone: { type: String, default: null },
        surface: { type: String, default: null },
      },
      capturedAt: { type: Date, default: null },
    },

    // Email Notification Tracking
    emailSent: { type: Boolean, default: null, index: true },
    emailSentAt: { type: Date, default: null },
    emailSkippedReason: { type: String, default: null },
  },
  { timestamps: true, _id: false },
);

TransactionSchema.index({ userId: 1, createdAt: -1 });
TransactionSchema.index({ userId: 1, createdAt: -1, status: 1 });
TransactionSchema.index({ userId: 1, type: 1, status: 1 });
TransactionSchema.index(
  { txHash: 1 },
  { unique: true, partialFilterExpression: { txHash: { $type: "string" } } },
);
TransactionSchema.index(
  { providerTxId: 1 },
  { sparse: true },
);
TransactionSchema.index(
  { "rampDetails.sep24TransactionId": 1 },
  { sparse: true },
);
TransactionSchema.index({ "audit.ip": 1, createdAt: -1 }, { sparse: true });
TransactionSchema.index({ "audit.device.id": 1, createdAt: -1 }, { sparse: true });

export const Transaction: Model<ITransaction> =
  mongoose.models.Transaction ||
  mongoose.model<ITransaction>("Transaction", TransactionSchema);
