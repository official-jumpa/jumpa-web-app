/**
 * Jumpa — Solana Sponsored Transactions & Gas Abstraction Engine
 *
 * Enables gas abstraction for Solana SPL tokens (USDC, USDT).
 * The platform sponsor wallet pays the network SOL gas and ATA rent fees,
 * while the user reimburses the network fee directly in the asset being sent
 * (e.g., 0.05 USDC) within the exact same atomic transaction.
 */

import {
  Connection,
  PublicKey,
  Keypair as SolKeypair,
  Transaction as SolTransaction,
  SystemProgram,
} from "@solana/web3.js";
import { sendAndConfirmTransactionPolling } from "./send-and-confirm";
import {
  getAssociatedTokenAddress,
  createAssociatedTokenAccountInstruction,
  createTransferInstruction,
  TOKEN_PROGRAM_ID,
} from "./spl-token";
import { environment } from "@/lib/environment";
import { convertToUsd } from "@/lib/functions/transactionLimitFunctions";
import bs58 from "bs58";
import { CONTRACT_ADDRESSES, getExplorerTxUrl, getSolanaRpcUrl } from "@/lib/blockchain";
import type { TransferResult } from "@/lib/chains/transfer-service";

/**
 * Standard SPL token fee configs on Solana
 */
export const SOLANA_SPL_MINTS: Record<
  string,
  { mint: string; decimals: number }
> = {
  USDC: CONTRACT_ADDRESSES.solana.mainnet.USDC,
  USDT: CONTRACT_ADDRESSES.solana.mainnet.USDT,
};

/**
 * Parses any Solana private key format (64-byte hex, 32-byte seed hex, JSON array, or base58).
 */
export async function parseSolanaKeypair(key: string): Promise<SolKeypair> {
  const trimmed = key.trim();

  // 1. JSON array format: "[1,2,3,...]"
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    try {
      const arr = JSON.parse(trimmed);
      return await SolKeypair.fromSecretKey(Uint8Array.from(arr));
    } catch (e: any) {
      throw new Error(`Failed to parse Solana secret key JSON array: ${e.message}`);
    }
  }

  // 2. Hex format (with or without 0x prefix)
  const cleanHex = trimmed.replace(/^0x/, "");
  if (/^[0-9a-fA-F]+$/.test(cleanHex)) {
    if (cleanHex.length === 128) {
      // 64 bytes = 32-byte secret + 32-byte public
      return await SolKeypair.fromSecretKey(Buffer.from(cleanHex, "hex"));
    }
    if (cleanHex.length === 64) {
      // 32-byte seed
      return await SolKeypair.fromSeed(Buffer.from(cleanHex, "hex").subarray(0, 32));
    }
  }

  // 3. Base58 format (Phantom, Solflare, Solana CLI export)
  try {
    const decoded = bs58.decode(trimmed);
    if (decoded.length === 64) {
      return await SolKeypair.fromSecretKey(decoded);
    }
    if (decoded.length === 32) {
      return await SolKeypair.fromSeed(decoded);
    }
    throw new Error(`Unexpected decoded base58 key length: ${decoded.length}`);
  } catch (err: any) {
    throw new Error(`Invalid Solana private key: ${err?.message || String(err)}`);
  }
}

/**
 * Retrieves the Jumpa platform sponsor keypair from environment variables.
 * Returns null if SPONSORED_FEE_SOLANA_KEY is not configured.
 */
export async function getSolanaSponsorKeypair(): Promise<SolKeypair | null> {
  const secret = environment.SPONSORED_FEE_SOLANA_KEY?.trim();
  if (!secret) return null;
  try {
    return await parseSolanaKeypair(secret);
  } catch (err) {
    console.error("[Solana Sponsor] Invalid SPONSORED_FEE_SOLANA_KEY:", err);
    return null;
  }
}

/**
 * Returns the public key where platform fees should be collected.
 * Defaults to the sponsor keypair's public key if FEE_WALLET_SOLANA is not specified.
 */
export async function getSolanaFeeCollectorPubkey(): Promise<PublicKey | null> {
  const configured = environment.FEE_WALLET_SOLANA?.trim();
  if (configured) {
    try {
      return new PublicKey(configured);
    } catch (err) {
      console.error(
        "[Solana Sponsor] Invalid FEE_WALLET_SOLANA:",
        err,
      );
    }
  }
  const sponsor = await getSolanaSponsorKeypair();
  return sponsor ? sponsor.publicKey : null;
}

export interface SolanaFeeCalculation {
  feeAmount: number;
  feeRaw: bigint;
  finalDestAddress: PublicKey;
  ataNeedsCreation: boolean;
  isSponsored: boolean;
}

/** Added to the sponsor fee when Jumpa pays the recipient's token-account rent (~0.00204 SOL). */
export const ATA_RENT_SURCHARGE_USD = 0.3;

/**
 * Computes the required fee for an SPL token transfer.
 * If the destination ATA does not exist on-chain, accounts for rent-exemption surcharge (~0.30 USD)
 * so Jumpa is fully compensated for funding the ATA creation.
 */
export async function calculateSolanaSponsoredFee(params: {
  connection: Connection;
  mintPubkey: PublicKey;
  recipientPubkey: PublicKey;
  tokenDecimals: number;
}): Promise<SolanaFeeCalculation> {
  const { connection, mintPubkey, recipientPubkey, tokenDecimals } = params;

  let finalDestAddress = recipientPubkey;
  let ataNeedsCreation = false;

  // Check if destination is already a Token Account
  const accountInfo = await connection.getAccountInfo(recipientPubkey);
  if (
    accountInfo &&
    accountInfo.owner.toBase58() === TOKEN_PROGRAM_ID.toBase58()
  ) {
    finalDestAddress = recipientPubkey;
    ataNeedsCreation = false;
  } else {
    // Derive Associated Token Address (ATA)
    const destATA = await getAssociatedTokenAddress(
      mintPubkey,
      recipientPubkey,
      true, // allowOwnerOffCurve: supports PDAs & contract deposit vaults
    );
    finalDestAddress = destATA;

    const ataInfo = await connection.getAccountInfo(destATA);
    if (!ataInfo) {
      ataNeedsCreation = true;
    }
  }

  // Base platform fee
  const baseFeeUsd = environment.FEE_USD_AMOUNT_SOLANA;

  const ataRentSurchargeUsd = ataNeedsCreation ? ATA_RENT_SURCHARGE_USD : 0.0;
  const totalFeeAmount = baseFeeUsd + ataRentSurchargeUsd;

  const feeRaw = BigInt(
    Math.round(totalFeeAmount * Math.pow(10, tokenDecimals)),
  );

  return {
    feeAmount: totalFeeAmount,
    feeRaw,
    finalDestAddress,
    ataNeedsCreation,
    isSponsored: true,
  };
}

/**
 * Builds, signs, and executes an atomic sponsored SPL token transfer on Solana.
 *
 * Transaction Structure:
 * - feePayer: SponsorKeypair (pays the SOL gas)
 * - Instruction 0 (Conditional): Sponsor creates destination ATA if it does not exist
 * - Instruction 1 (Conditional): Sponsor creates fee collector ATA if it does not exist
 * - Instruction 2: User transfers `amount` tokens to destination ATA
 * - Instruction 3: User transfers `feeAmount` tokens to Jumpa fee collector ATA
 *
 * Signers: [userKeypair, sponsorKeypair]
 */
export async function executeSponsoredSplTransfer(params: {
  userKeypair: SolKeypair;
  destination: string;
  amount: string | number;
  asset: string;
  connection?: Connection;
}): Promise<TransferResult> {
  const { userKeypair, destination, amount, asset } = params;

  const sponsorKeypair = await getSolanaSponsorKeypair();
  if (!sponsorKeypair) {
    throw new Error(
      "Solana transaction sponsorship is not configured on this server.",
    );
  }

  const feeCollectorPubkey = await getSolanaFeeCollectorPubkey();
  if (!feeCollectorPubkey) {
    throw new Error("Solana fee collection address could not be resolved.");
  }

  const upperAsset = asset.toUpperCase();
  const tokenInfo = SOLANA_SPL_MINTS[upperAsset];
  if (!tokenInfo) {
    throw new Error(
      `Asset ${asset} is not a supported sponsored SPL token on Solana.`,
    );
  }

  const numAmount = typeof amount === "number" ? amount : parseFloat(amount);
  if (isNaN(numAmount) || numAmount <= 0) {
    throw new Error("Invalid transfer amount");
  }

  const connection =
    params.connection || new Connection(getSolanaRpcUrl(), "confirmed");
  const mintPubkey = new PublicKey(tokenInfo.mint);
  const recipientPubkey = new PublicKey(destination);

  console.log(
    `[Solana Sponsor] Preparing sponsored ${upperAsset} transfer of ${numAmount} to ${destination}...`,
  );

  // 1. Calculate Fee & ATA status
  const feeCalc = await calculateSolanaSponsoredFee({
    connection,
    mintPubkey,
    recipientPubkey,
    tokenDecimals: tokenInfo.decimals,
  });

  console.log(
    `[Solana Sponsor] Fee: ${feeCalc.feeAmount} ${upperAsset} (ATA creation needed: ${feeCalc.ataNeedsCreation})`,
  );

  // 2. Derive User's Source ATA & verify balance
  const sourceATA = await getAssociatedTokenAddress(
    mintPubkey,
    userKeypair.publicKey,
    true,
  );

  const sourceAccountInfo = await connection.getAccountInfo(sourceATA);
  if (!sourceAccountInfo) {
    throw new Error(
      `Insufficient ${upperAsset} balance. You need at least ${numAmount.toFixed(4)} ${upperAsset}.`,
    );
  }

  const tokenBalanceRes = await connection.getTokenAccountBalance(sourceATA);
  const totalRequired = numAmount + feeCalc.feeAmount;
  const rawTransferAmount = BigInt(
    Math.round(numAmount * Math.pow(10, tokenInfo.decimals)),
  );

  // Compared in raw units: float sums can overshoot an exact balance by one ulp.
  if (
    BigInt(tokenBalanceRes.value.amount) <
    rawTransferAmount + feeCalc.feeRaw
  ) {
    throw new Error(
      `Insufficient ${upperAsset} balance to complete the transaction. You need at least ${totalRequired.toFixed(4)} ${upperAsset}.`,
    );
  }

  // 3. Assemble Atomic Transaction
  const transaction = new SolTransaction();
  transaction.feePayer = sponsorKeypair.publicKey;

  // 3a. If destination ATA needs creation, sponsor creates it
  if (feeCalc.ataNeedsCreation) {
    console.log(
      `[Solana Sponsor] Prepending ATA creation instruction for recipient: ${feeCalc.finalDestAddress.toBase58()}`,
    );
    transaction.add(
      createAssociatedTokenAccountInstruction(
        sponsorKeypair.publicKey, // Payer of rent-exempt reserve
        feeCalc.finalDestAddress,
        recipientPubkey,
        mintPubkey,
      ),
    );
  }

  // 3b. Derive Jumpa fee collection ATA and ensure it exists
  const feeCollectorATA = await getAssociatedTokenAddress(
    mintPubkey,
    feeCollectorPubkey,
    true,
  );
  const feeCollectorAtaInfo = await connection.getAccountInfo(feeCollectorATA);
  if (!feeCollectorAtaInfo) {
    console.log(
      `[Solana Sponsor] Prepending ATA creation instruction for Jumpa fee collector: ${feeCollectorATA.toBase58()}`,
    );
    transaction.add(
      createAssociatedTokenAccountInstruction(
        sponsorKeypair.publicKey, // Payer of rent
        feeCollectorATA,
        feeCollectorPubkey,
        mintPubkey,
      ),
    );
  }

  // 3c. Instruction 1: User -> Destination
  transaction.add(
    createTransferInstruction(
      sourceATA,
      feeCalc.finalDestAddress,
      userKeypair.publicKey,
      rawTransferAmount,
    ),
  );

  // 3d. Instruction 2: User -> Jumpa Fee Collector
  transaction.add(
    createTransferInstruction(
      sourceATA,
      feeCollectorATA,
      userKeypair.publicKey,
      feeCalc.feeRaw,
    ),
  );

  // 4. Submit & Confirm Transaction
  console.log(
    `[Solana Sponsor] Broadcasting sponsored transaction with fee payer ${sponsorKeypair.publicKey.toBase58()}...`,
  );

  const txHash = await sendAndConfirmTransactionPolling(
    connection,
    transaction,
    [userKeypair, sponsorKeypair],
    {
      commitment: "confirmed",
    },
  );

  const explorerUrl = getExplorerTxUrl("solana", txHash);
  console.log(
    `[Solana Sponsor] Transfer confirmed! TxHash: ${txHash} (Fee: ${feeCalc.feeAmount} ${upperAsset})`,
  );

  return {
    success: true,
    txHash,
    explorerUrl,
    feePaid: `${feeCalc.feeAmount} ${upperAsset}`,
    fromAddress: userKeypair.publicKey.toBase58(),
  };
}

export interface SolanaSwapFee {
  /** Jumpa's service fee, in USD. */
  serviceUsd: number;
  /** Rent for the output token account when the wallet doesn't hold that token yet, in USD. */
  accountUsd: number;
  /** Both, in the input token; it comes out of the amount being swapped. */
  inToken: number;
}

/** Jumpa's fee on a Solana swap; the quote and the swap both price it here so they agree. */
export async function getSolanaSwapFee(params: {
  connection: Connection;
  /** The swapping wallet; without it no account rent is added. */
  owner?: PublicKey;
  fromToken: string;
  toMint: string;
}): Promise<SolanaSwapFee> {
  const { connection, owner, fromToken, toMint } = params;

  let accountUsd = 0;
  if (owner && toMint !== CONTRACT_ADDRESSES.solana.mainnet.SOL.mint) {
    try {
      const ata = await getAssociatedTokenAddress(
        new PublicKey(toMint),
        owner,
        true,
      );
      if (!(await connection.getAccountInfo(ata))) {
        accountUsd = ATA_RENT_SURCHARGE_USD;
      }
    } catch (err) {
      console.warn("[getSolanaSwapFee] Token account check failed:", err);
    }
  }

  const serviceUsd = environment.FEE_USD_AMOUNT_SOLANA;
  const totalUsd = serviceUsd + accountUsd;
  if (fromToken.toUpperCase() !== "SOL") {
    return { serviceUsd, accountUsd, inToken: totalUsd };
  }

  const solPrice = (await convertToUsd(1, "SOL").catch(() => 150)) || 150;
  return {
    serviceUsd,
    accountUsd,
    inToken: Number((totalUsd / solPrice).toFixed(6)),
  };
}

/**
 * Collects the platform sponsorship fee (from environment.FEE_USD_AMOUNT_SOLANA + ATA rent surcharge)
 * from the user's wallet in the input token (USDC, USDT, or SOL) to the Jumpa fee collector.
 * The transaction fee itself is paid by the sponsorKeypair.
 */
export async function collectSolanaSwapFee(params: {
  userKeypair: SolKeypair;
  tokenSymbol: string;
  amountToken: number;
  connection?: Connection;
}): Promise<string | null> {
  const {
    userKeypair,
    tokenSymbol,
    amountToken,
    connection = new Connection(getSolanaRpcUrl(), "confirmed"),
  } = params;

  const sponsorKeypair = await getSolanaSponsorKeypair();
  const feeCollectorPubkey = await getSolanaFeeCollectorPubkey();
  if (!sponsorKeypair || !feeCollectorPubkey || amountToken <= 0) return null;

  const upperToken = tokenSymbol.toUpperCase();

  try {
    const transaction = new SolTransaction();
    transaction.feePayer = sponsorKeypair.publicKey;

    if (upperToken === "SOL") {
      const lamports = BigInt(Math.round(amountToken * 1e9));
      transaction.add(
        SystemProgram.transfer({
          fromPubkey: userKeypair.publicKey,
          toPubkey: feeCollectorPubkey,
          lamports,
        }),
      );
    } else {
      const tokenInfo = SOLANA_SPL_MINTS[upperToken];
      if (!tokenInfo) return null;

      const mintPubkey = new PublicKey(tokenInfo.mint);
      const sourceATA = await getAssociatedTokenAddress(
        mintPubkey,
        userKeypair.publicKey,
        true,
      );
      const feeCollectorATA = await getAssociatedTokenAddress(
        mintPubkey,
        feeCollectorPubkey,
        true,
      );

      // Ensure feeCollectorATA exists
      const feeCollectorAtaInfo = await connection.getAccountInfo(feeCollectorATA);
      if (!feeCollectorAtaInfo) {
        transaction.add(
          createAssociatedTokenAccountInstruction(
            sponsorKeypair.publicKey,
            feeCollectorATA,
            feeCollectorPubkey,
            mintPubkey,
          ),
        );
      }

      const rawAmount = BigInt(
        Math.round(amountToken * Math.pow(10, tokenInfo.decimals)),
      );
      transaction.add(
        createTransferInstruction(
          sourceATA,
          feeCollectorATA,
          userKeypair.publicKey,
          rawAmount,
        ),
      );
    }

    const txHash = await sendAndConfirmTransactionPolling(
      connection,
      transaction,
      [userKeypair, sponsorKeypair],
      { commitment: "confirmed" },
    );
    console.log(
      `[Solana Swap Sponsor] Collected fee (${amountToken} ${upperToken}) TxHash: ${txHash}`,
    );
    return txHash;
  } catch (err: any) {
    console.warn(
      `[Solana Swap Sponsor] Fee collection note:`,
      err?.message || err,
    );
    return null;
  }
}

