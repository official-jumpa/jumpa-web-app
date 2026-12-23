import * as StellarSdk from "@stellar/stellar-sdk";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { captureRequestAuditContext } from "@/lib/audit/request-context";
import {
  authenticateSep10,
  deriveStellarKeypairFromMnemonic,
  getSep24AnchorPresets,
  initiateSep24Interactive,
} from "@/lib/chains/stellar";
import { decryptMnemonic } from "@/lib/crypto";
import { verifyWalletPin } from "@/lib/execution/verify-pin";
import { requireActiveUser } from "@/lib/functions/permissionFunctions";
import { createTransactionRecord } from "@/lib/functions/transactionFunctions";
import { logUserActivity } from "@/lib/functions/userFunctions";
import { findWalletForUser } from "@/lib/functions/walletFunctions";
import { formatOneLineError } from "@/lib/utils/api-best-practices";
import { formatZodError } from "@/lib/validations/validation-helper";

const initiateSchema = z.object({
  pin: z.string().regex(/^\d{4}$/, "PIN must be 4 digits"),
  anchor: z.string().min(2).max(128).optional().default("anclap"),
  type: z.enum(["deposit", "withdraw"]),
  assetCode: z.string().min(2).max(12).optional(),
  amount: z
    .union([z.string(), z.number()])
    .optional()
    .transform((v) => (v !== undefined && v !== "" ? String(v) : undefined)),
  email: z.string().optional(),
});

/**
 * POST /api/v1/stellar/sep24/initiate
 *
 * 1. Authenticates the Jumpa user and verifies their 4-digit PIN.
 * 2. Decrypts their Stellar keypair in memory and completes SEP-10 Web Auth.
 * 3. Calls the anchor's SEP-24 `/transactions/{deposit|withdraw}/interactive`.
 * 4. Persists a PENDING ONRAMP/OFFRAMP Transaction record in MongoDB.
 * 5. Returns the anchor's interactive webview URL and SEP-10 JWT for status polling.
 */
export async function POST(req: NextRequest) {
  try {
    const authResult = await requireActiveUser({
      rateLimit: { tier: "high", action: "sep24_initiate" },
    });
    if (!authResult.ok) return authResult.response;

    const body = await req.json().catch(() => ({}));
    const parsed = initiateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(formatZodError(parsed.error), { status: 400 });
    }

    const { pin, anchor, type, amount, email } = parsed.data;
    const userId = authResult.userId;

    const wallet = await findWalletForUser(userId);
    if (!wallet) {
      return NextResponse.json(
        { success: false, error: "Wallet not found" },
        { status: 404 },
      );
    }

    const pinResult = await verifyWalletPin(wallet, pin, { userId });
    if (!pinResult.ok) {
      return NextResponse.json(
        { success: false, error: pinResult.error },
        { status: pinResult.status },
      );
    }

    let userKeypair: StellarSdk.Keypair;
    try {
      const phrase = decryptMnemonic(
        wallet.encryptedMnemonic,
        wallet.iv,
        wallet.salt,
        pin,
      );
      const derived = deriveStellarKeypairFromMnemonic(phrase);
      userKeypair = StellarSdk.Keypair.fromSecret(derived.secretKey);
    } catch {
      return NextResponse.json(
        { success: false, error: "Incorrect PIN" },
        { status: 401 },
      );
    }

    const cleanAnchor = anchor.trim().toLowerCase();
    const preset = getSep24AnchorPresets().find(
      (p) => p.id === cleanAnchor || p.domain.toLowerCase() === cleanAnchor,
    );
    if (!preset) {
      return NextResponse.json(
        { success: false, error: "Unsupported SEP-24 anchor" },
        { status: 400 },
      );
    }
    const assetCode = (parsed.data.assetCode || preset.defaultAsset).toUpperCase();
    const account = userKeypair.publicKey();

    // Execute real SEP-10 challenge-response authentication
    const { token: sep10Token, anchorConfig } = await authenticateSep10({
      domain: preset.domain,
      userKeypair,
      useClientDomain: preset.requiresClientDomain,
    });

    // Request real SEP-24 interactive URL from anchor
    const interactive = await initiateSep24Interactive({
      transferServerSep24: anchorConfig.transferServerSep24,
      jwt: sep10Token,
      type,
      assetCode,
      account,
      amount,
      email: email || authResult.session.user.email || undefined,
    });

    // Persist pending transaction in unified ledger
    const numericAmount = amount ? Number.parseFloat(amount) : 0;
    const providerKey =
      preset.id === "moneygram" ||
      preset.id === "anclap" ||
      preset.id === "testanchor"
        ? preset.id
        : "sep24";

    const tx = await createTransactionRecord(
      {
        userId,
        walletId: wallet._id,
        type: type === "deposit" ? "ONRAMP" : "OFFRAMP",
        status: "PENDING",
        chain: "stellar",
        network: anchorConfig.network,
        fromAddress: type === "withdraw" ? account : undefined,
        toAddress: type === "deposit" ? account : undefined,
        amount: amount || "0",
        token: assetCode,
        rampDetails: {
          provider: providerKey,
          fiatCurrency: assetCode,
          fiatAmount: Number.isFinite(numericAmount) ? numericAmount : 0,
          reference: interactive.id,
          sep24TransactionId: interactive.id,
          sep24InteractiveUrl: interactive.url,
          anchorDomain: anchorConfig.domain,
          anchorStatus: "incomplete",
          settlementStatus: "PENDING",
        },
      },
      { audit: await captureRequestAuditContext({ req }) },
    );

    logUserActivity({
      userId,
      action: type === "deposit" ? "ONRAMP_INITIATED" : "OFFRAMP_INITIATED",
      details: {
        provider: providerKey,
        sep24TransactionId: interactive.id,
        assetCode,
        amount: amount || "0",
        network: anchorConfig.network,
      },
      req,
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      data: {
        transactionId: tx._id,
        sep24TransactionId: interactive.id,
        interactiveUrl: interactive.url,
        sep10Token,
        anchorId: preset.id,
        anchorName: preset.name,
        anchorDomain: anchorConfig.domain,
        network: anchorConfig.network,
        assetCode,
        account,
        type,
      },
    });
  } catch (err) {
    console.error(`[SEP24 Initiate] Error: ${formatOneLineError(err)}`);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : "Unable to start SEP-24 interactive session",
      },
      { status: 424 },
    );
  }
}
