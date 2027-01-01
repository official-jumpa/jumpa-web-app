/**
 * Jumpa — On-Chain Offramp Token Transfer Executor
 *
 * Executes real on-chain token transfers to Switch's deposit address on Base or Solana.
 */

import {
  Connection,
  PublicKey,
  Keypair as SolKeypair,
  Transaction as SolTransaction,
} from "@solana/web3.js";
import { sendAndConfirmTransactionPolling } from "@/lib/chains/solana/send-and-confirm";
import {
  getOrCreateAssociatedTokenAccount,
  createTransferInstruction,
  getAssociatedTokenAddress,
  createAssociatedTokenAccountInstruction,
  TOKEN_PROGRAM_ID,
} from "./solana/spl-token";
import * as bip39 from "bip39";
import { derivePath } from "ed25519-hd-key";

import { createPublicClient, createWalletClient, http, parseUnits } from "viem";
import { base, mainnet } from "viem/chains";
import { mnemonicToAccount, privateKeyToAccount } from "viem/accounts";
import { environment } from "@/lib/environment";
import { submitCentiivStellarPayment } from "@/lib/functions/centiivFunctions";
import * as StellarSdk from "@stellar/stellar-sdk";
import {
  ATA_RENT_SURCHARGE_USD,
  getSolanaSponsorKeypair,
  executeSponsoredSplTransfer,
  parseSolanaKeypair,
} from "./solana/sponsor";
import {
  getBaseFeeAmount,
  getEthereumFeeAmount,
  getEvmSponsorAccount,
  executeSponsoredBaseUsdcTransfer,
  executeSponsoredEvmUsdcTransfer,
  executeSponsoredEvmErc20Transfer,
} from "./evm/sponsor";

const ERC20_ABI = [
  {
    name: "balanceOf",
    type: "function",
    inputs: [{ name: "owner", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    name: "transfer",
    type: "function",
    inputs: [
      { name: "to", type: "address" },
      { name: "value", type: "uint256" },
    ],
    outputs: [{ name: "", type: "boolean" }],
  },
] as const;

import { CONTRACT_ADDRESSES, getExplorerTxUrl, getRpcUrl, getSolanaRpcUrl } from "@/lib/blockchain";

import { quoteTronTokenSend, sendTronToken } from "@/lib/chains/tron/sponsor";
import { isGasSponsorshipUnavailableError } from "@/lib/chains/gas-sponsorship";

// Routing thresholds, shared with getOfframpAllowance so its fee matches the transfer.
/** Below this a Solana cash-out goes through the gas sponsor. */
const SOLANA_MIN_GAS_SOL = 0.002;
/** Rent the ATA program enforces for a 165-byte token account on mainnet. */
const SPL_ATA_RENT_LAMPORTS = BigInt(2039280);
/** Base and priority fees on top of that rent. */
const SOLANA_TX_FEE_BUFFER_LAMPORTS = BigInt(50000);
/** Below this an EVM cash-out goes through the gas sponsor. */
const EVM_MIN_GAS_ETH = { ethereum: 0.001, base: 0.0003 } as const;

export interface OfframpAssetConfig {
  chain: "base" | "solana" | "stellar" | "ethereum" | "tron";
  address?: string; // For EVM / Tron
  mint?: string; // For Solana
  decimals: number;
}

export const OFFRAMP_ASSETS: Record<string, OfframpAssetConfig> = {
  "stellar:usdc": {
    chain: "stellar" as any,
    decimals: 7,
  },
  "base:usdc": {
    chain: "base",
    address: CONTRACT_ADDRESSES.base.mainnet.USDC.address,
    decimals: CONTRACT_ADDRESSES.base.mainnet.USDC.decimals,
  },
  "solana:usdc": {
    chain: "solana",
    mint: CONTRACT_ADDRESSES.solana.mainnet.USDC.mint,
    decimals: CONTRACT_ADDRESSES.solana.mainnet.USDC.decimals,
  },
  "solana:usdt": {
    chain: "solana",
    mint: CONTRACT_ADDRESSES.solana.mainnet.USDT.mint,
    decimals: CONTRACT_ADDRESSES.solana.mainnet.USDT.decimals,
  },
  "ethereum:usdc": {
    chain: "ethereum",
    address: CONTRACT_ADDRESSES.ethereum.mainnet.USDC.address,
    decimals: CONTRACT_ADDRESSES.ethereum.mainnet.USDC.decimals,
  },
  "ethereum:usdt": {
    chain: "ethereum",
    address: CONTRACT_ADDRESSES.ethereum.mainnet.USDT.address,
    decimals: CONTRACT_ADDRESSES.ethereum.mainnet.USDT.decimals,
  },
  "eth:usdc": {
    chain: "ethereum",
    address: CONTRACT_ADDRESSES.ethereum.mainnet.USDC.address,
    decimals: CONTRACT_ADDRESSES.ethereum.mainnet.USDC.decimals,
  },
  "eth:usdt": {
    chain: "ethereum",
    address: CONTRACT_ADDRESSES.ethereum.mainnet.USDT.address,
    decimals: CONTRACT_ADDRESSES.ethereum.mainnet.USDT.decimals,
  },
  "tron:usdt": {
    chain: "tron",
    address: CONTRACT_ADDRESSES.tron.mainnet.USDT.address,
    decimals: CONTRACT_ADDRESSES.tron.mainnet.USDT.decimals,
  },
  "tron:usdc": {
    chain: "tron",
    address: CONTRACT_ADDRESSES.tron.mainnet.USDC.address,
    decimals: CONTRACT_ADDRESSES.tron.mainnet.USDC.decimals,
  },
};

export interface OfframpExecutionResult {
  success: boolean;
  txHash?: string;
  explorerUrl?: string;
  error?: string;
  /** "PENDING" when Horizon timed out (504) but the tx may still land on-chain */
  txStatus?: "CONFIRMED" | "PENDING";
}

export async function executeOfframpTransfer(options: {
  mnemonic: string;
  asset: string;
  depositAddress: string;
  amount: number | string;
  feeRecipient?: string;
  feeAmount?: number | string;
  /** Needed on Tron, where gas Jumpa sponsors is billed to the user. */
  userId?: string;
}): Promise<OfframpExecutionResult> {
  const { mnemonic, asset, depositAddress, amount, feeRecipient, feeAmount, userId } = options;
  let normalizedAsset = (asset || "").toLowerCase().trim();
  if (normalizedAsset.startsWith("eth:")) {
    normalizedAsset = `ethereum:${normalizedAsset.slice(4)}`;
  }

  // Differentiate between EVM, Stellar, Tron, and Solana using deposit address format
  const cleanDeposit = (depositAddress || "").trim();
  const isEvmDeposit = cleanDeposit.startsWith("0x");
  const isStellarDeposit = cleanDeposit.startsWith("G") && cleanDeposit.length === 56;
  const isTronDeposit = cleanDeposit.startsWith("T") && cleanDeposit.length === 34;
  const isSolanaDeposit = !isEvmDeposit && !isStellarDeposit && !isTronDeposit && cleanDeposit.length > 0;

  if (isEvmDeposit) {
    if (normalizedAsset.startsWith("solana:") || normalizedAsset.startsWith("tron:")) {
      const token = normalizedAsset.split(":")[1] || "usdc";
      normalizedAsset = token === "usdt" ? "ethereum:usdt" : "ethereum:usdc";
      console.warn(
        `[OfframpTransfer] Deposit address is EVM (0x). Corrected asset to ${normalizedAsset}.`,
      );
    } else if (!normalizedAsset.includes(":")) {
      normalizedAsset = normalizedAsset === "usdt" ? "ethereum:usdt" : "ethereum:usdc";
    }
  } else if (isTronDeposit) {
    const token = normalizedAsset.split(":")[1] || "usdt";
    normalizedAsset = `tron:${token}`;
  } else if (isSolanaDeposit) {
    if (
      normalizedAsset.startsWith("ethereum:") ||
      normalizedAsset.startsWith("base:") ||
      normalizedAsset.startsWith("eth:") ||
      normalizedAsset.startsWith("tron:")
    ) {
      const token = normalizedAsset.split(":")[1] || "usdc";
      normalizedAsset = `solana:${token}`;
      console.warn(
        `[OfframpTransfer] Deposit address is Solana (Base58). Corrected asset to ${normalizedAsset}.`,
      );
    } else if (!normalizedAsset.includes(":")) {
      normalizedAsset = `solana:${normalizedAsset}`;
    }
  } else if (isStellarDeposit) {
    normalizedAsset = "stellar:usdc";
  }

  const config = OFFRAMP_ASSETS[normalizedAsset];

  if (!config) {
    return {
      success: false,
      error: `Unsupported asset "${asset}" for automated on-chain offramp transfer.`,
    };
  }

  const numAmount = Number(amount);
  if (isNaN(numAmount) || numAmount <= 0) {
    return {
      success: false,
      error: "Invalid deposit amount.",
    };
  }

  try {
    // ── 1. Base / EVM Transfer
    if (config.chain === "stellar") {
      try {
        const seed = await bip39.mnemonicToSeed(mnemonic);
        const derivationPath = "m/44'/148'/0'";
        const derivedSeed = derivePath(derivationPath, seed.toString("hex")).key;
        const keypair = StellarSdk.Keypair.fromRawEd25519Seed(Buffer.from(derivedSeed));
        const secret = keypair.secret();
        
        console.log(`[OfframpTransfer] Stellar account: ${keypair.publicKey()}`);
        
        const txRes = await submitCentiivStellarPayment({
          destinationAddress: depositAddress,
          usdcAmount: amount.toString(),
          userSecretKey: secret,
          feeRecipient: feeRecipient || environment.FEE_WALLET_STELLAR,
          feeAmount: feeAmount,
        });

        if (txRes.status === "pending") {
          console.log(
            `[OfframpTransfer] Stellar tx ${txRes.hash} is PENDING onchain. Centiiv will detect the payment when its complete.`,
          );
          return {
            success: true,
            txHash: txRes.hash,
            explorerUrl: `https://stellar.expert/explorer/public/tx/${txRes.hash}`,
            txStatus: "PENDING",
          };
        }

        return {
          success: true,
          txHash: txRes.hash,
          explorerUrl: `https://stellar.expert/explorer/public/tx/${txRes.hash}`,
          txStatus: "CONFIRMED",
        };
      } catch (err: any) {
        let details = err.message;
        if (err.response && err.response.data) {
          details += " - " + JSON.stringify(err.response.data);
        }
        console.error("Stellar error:", details);
        return { success: false, error: "Stellar transfer failed: " + details };
      }
    }

    if (config.chain === "base" || config.chain === "ethereum") {
      const isEthereum = config.chain === "ethereum";
      const rpc = getRpcUrl(config.chain);
      const viemChain = isEthereum ? mainnet : base;
      const networkName = isEthereum ? "Ethereum" : "Base";

      console.log(`[OfframpTransfer] Using ${networkName} RPC: ${rpc}`);

      const publicClient = createPublicClient({
        chain: viemChain,
        transport: http(rpc),
      });
      const walletClient = createWalletClient({
        chain: viemChain,
        transport: http(rpc),
      });

      const isMnemonic = mnemonic.trim().split(/\s+/).length >= 12;
      const account = isMnemonic
        ? mnemonicToAccount(mnemonic.trim())
        : privateKeyToAccount(
            (mnemonic.trim().startsWith("0x")
              ? mnemonic.trim()
              : `0x${mnemonic.trim()}`) as `0x${string}`,
          );
      const tokenAddress = config.address as `0x${string}`;
      const isUsdc = normalizedAsset.includes("usdc") || asset.toLowerCase().includes("usdc");
      const isUsdt = normalizedAsset.includes("usdt") || asset.toLowerCase().includes("usdt");

      // Pre-flight check: Gas (ETH) balance
      const ethBalanceWei = await publicClient.getBalance({
        address: account.address,
      });
      const ethBalance = Number(ethBalanceWei) / 1e18;
      
      const minimumGas = EVM_MIN_GAS_ETH[config.chain];
      if (ethBalance < minimumGas) {
        if ((isUsdc || isUsdt) && getEvmSponsorAccount()) {
          console.log(
            `[OfframpTransfer] User ${networkName} ETH (${ethBalance} ETH) < ${minimumGas} ETH — routing through ${networkName} ${isUsdc ? "USDC" : "USDT"} sponsor engine...`,
          );
          try {
            const sponsoredRes = isUsdc
              ? await executeSponsoredEvmUsdcTransfer({
                  mnemonicOrPrivateKey: mnemonic.trim(),
                  destination: depositAddress,
                  amount: numAmount,
                  chain: isEthereum ? "ethereum" : "base",
                })
              : await executeSponsoredEvmErc20Transfer({
                  mnemonicOrPrivateKey: mnemonic.trim(),
                  destination: depositAddress,
                  amount: numAmount,
                  asset: "USDT",
                  chain: isEthereum ? "ethereum" : "base",
                  skipFeeCollection: true,
                });

            return {
              success: true,
              txHash: sponsoredRes.txHash,
              explorerUrl: sponsoredRes.explorerUrl,
            };
          } catch (sponsorErr: any) {
            if (!isGasSponsorshipUnavailableError(sponsorErr)) {
              console.error(`[OfframpTransfer] Sponsored ${networkName} transfer error:`, sponsorErr);
            }
            return {
              success: false,
              error: sponsorErr?.message || `Sponsored ${networkName} offramp transfer failed`,
            };
          }
        }

        return {
          success: false,
          error: `Insufficient ETH balance on ${networkName} network to pay gas fees (minimum ${minimumGas} ETH required).`,
        };
      }

      // Pre-flight check: Token balance
      const tokenBalanceWei = await publicClient.readContract({
        address: tokenAddress,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [account.address],
      });
      const tokenBalance =
        Number(tokenBalanceWei) / Math.pow(10, config.decimals);
      console.log(
        `[OfframpTransfer] Asset ${asset} Balance: ${tokenBalance}, Needed: ${numAmount}`,
      );
      if (tokenBalance < numAmount) {
        return {
          success: false,
          error: `Insufficient ${asset.split(":")[1]?.toUpperCase()} balance on ${networkName} (available: ${tokenBalance.toFixed(2)}, required: ${numAmount}).`,
        };
      }

      const amountUnits = parseUnits(String(numAmount), config.decimals);

      console.log(
        `[OfframpTransfer] Writing ERC20 transfer to ${depositAddress} (${amountUnits} units) on ${networkName}...`,
      );

      const txHash = await walletClient.writeContract({
        account,
        address: tokenAddress,
        abi: ERC20_ABI,
        functionName: "transfer",
        args: [depositAddress as `0x${string}`, amountUnits],
      });

      console.log(`[OfframpTransfer] ${networkName} transfer sent! TxHash: ${txHash}`);

      return {
        success: true,
        txHash,
        explorerUrl: getExplorerTxUrl(config.chain, txHash),
      };
    }

    // ── 2. Solana Transfer
    if (config.chain === "solana") {
      const solRpc = getSolanaRpcUrl();
      console.log(`[OfframpTransfer] Using Solana RPC: ${solRpc}`);
      const connection = new Connection(solRpc, "confirmed");

      const isMnemonic = mnemonic.trim().split(/\s+/).length >= 12;
      let solKeypair: SolKeypair;
      if (isMnemonic) {
        const seed = bip39.mnemonicToSeedSync(mnemonic.trim());
        const solDerived = derivePath(
          "m/44'/501'/0'/0'",
          seed.toString("hex"),
        ).key;
        solKeypair = await SolKeypair.fromSeed(solDerived);
      } else {
        solKeypair = await parseSolanaKeypair(mnemonic);
      }

      console.log(
        `[OfframpTransfer] Solana sender address: ${solKeypair.publicKey.toBase58()}`,
      );

      // Pre-flight check: SOL gas balance
      const lamports = await connection.getBalance(solKeypair.publicKey);
      const solBalance = Number(lamports) / 1e9;
      console.log(`[OfframpTransfer] balance: ${solBalance} SOL`);
      if (solBalance < SOLANA_MIN_GAS_SOL) {
        if (await getSolanaSponsorKeypair()) {
          console.log(
            `[OfframpTransfer] balance (${solBalance} SOL) < 0.002 SOL — routing through Solana sponsor engine...`,
          );
          try {
            const rawToken = asset.split(":")[1]?.toUpperCase() || "USDC";
            const sponsoredRes = await executeSponsoredSplTransfer({
              userKeypair: solKeypair,
              destination: depositAddress,
              amount: numAmount,
              asset: rawToken,
              connection,
            });
            return {
              success: true,
              txHash: sponsoredRes.txHash,
              explorerUrl: sponsoredRes.explorerUrl,
            };
          } catch (sponsorErr: any) {
            if (!isGasSponsorshipUnavailableError(sponsorErr)) {
              console.error("[OfframpTransfer] Sponsored transfer error:", sponsorErr);
            }
            return {
              success: false,
              error: sponsorErr?.message || "Sponsored Solana offramp transfer failed",
            };
          }
        }
        return {
          success: false,
          error: "Insufficient SOL balance for transaction fees (minimum 0.002 SOL required).",
        };
      }

      const mintPubkey = new PublicKey(config.mint!);
      const recipientPubkey = new PublicKey(depositAddress);

      // Check token balance
      const sourceATA = await getOrCreateAssociatedTokenAccount(
        connection,
        solKeypair,
        mintPubkey,
        solKeypair.publicKey,
      );

      const tokenBalanceRes = await connection.getTokenAccountBalance(
        sourceATA.address,
      );
      const tokenBalance = tokenBalanceRes.value.uiAmount || 0;
      console.log(
        `[OfframpTransfer] Solana Token Balance: ${tokenBalance}, Needed: ${numAmount}`,
      );
      if (tokenBalance < numAmount) {
        return {
          success: false,
          error: `Insufficient ${asset.split(":")[1]?.toUpperCase()} balance on Solana (available: ${tokenBalance.toFixed(2)}, required: ${numAmount}).`,
        };
      }

      // Check destination ATA
      let finalDestAddress = recipientPubkey;
      const recipientAccountInfo = await connection.getAccountInfo(recipientPubkey);

      const transaction = new SolTransaction();

      if (
        recipientAccountInfo &&
        recipientAccountInfo.owner.toBase58() === TOKEN_PROGRAM_ID.toBase58()
      ) {
        // Recipient is already a Token Account
        finalDestAddress = recipientPubkey;
      } else {
        // Recipient is a wallet owner or PDA: resolve its ATA
        const destATA = await getAssociatedTokenAddress(
          mintPubkey,
          recipientPubkey,
          true, // allowOwnerOffCurve
        );
        finalDestAddress = destATA;

        const destAtaInfo = await connection.getAccountInfo(destATA);
        if (!destAtaInfo) {
          // Destination ATA does not exist yet.
          // Note: On Solana mainnet, the deployed Associated Token Account Program enforces
          // a rent-exempt reserve of 2,039,280 lamports (~0.00203928 SOL) for a 165-byte account,
          // even if RPC getMinimumBalanceForRentExemption reports a lower value due to recent SIMD updates.
          // We must buffer for the full ATA rent (2,039,280 lamports) + base fee (5,000) + priority compute budget fees.
          let rpcRent = SPL_ATA_RENT_LAMPORTS;
          try {
            const fetched = await connection.getMinimumBalanceForRentExemption(165);
            if (fetched) {
              rpcRent = BigInt(fetched);
            }
          } catch {
            // fallback to SPL_ATA_RENT_LAMPORTS
          }
          const actualRentLamports = rpcRent > SPL_ATA_RENT_LAMPORTS ? rpcRent : SPL_ATA_RENT_LAMPORTS;
          const requiredLamports =
            actualRentLamports + SOLANA_TX_FEE_BUFFER_LAMPORTS; // ~0.00209 SOL
          const userLamports = BigInt(lamports);

          if (userLamports < requiredLamports) {
            if (await getSolanaSponsorKeypair()) {
              console.log(
                `[OfframpTransfer] Insufficient SOL for destination ATA creation (${solBalance.toFixed(5)} SOL < ${(Number(requiredLamports) / 1e9).toFixed(5)} SOL) — routing through Solana sponsor engine...`,
              );
              try {
                const rawToken = asset.split(":")[1]?.toUpperCase() || "USDC";
                const sponsoredRes = await executeSponsoredSplTransfer({
                  userKeypair: solKeypair,
                  destination: depositAddress,
                  amount: numAmount,
                  asset: rawToken,
                  connection,
                });
                return {
                  success: true,
                  txHash: sponsoredRes.txHash,
                  explorerUrl: sponsoredRes.explorerUrl,
                };
              } catch (sponsorErr: any) {
                console.error("[OfframpTransfer] Sponsored transfer error:", sponsorErr);
                return {
                  success: false,
                  error: sponsorErr?.message || "Sponsored Solana offramp transfer failed",
                };
              }
            }
            return {
              success: false,
              error: `Insufficient SOL balance. You have ${solBalance.toFixed(5)} SOL, but at least ${(Number(requiredLamports) / 1e9).toFixed(5)} SOL is required to create recipient token account on Solana.`,
            };
          }

          console.log(
            `[OfframpTransfer] Destination ATA not found. Prepending createAssociatedTokenAccountInstruction: ${destATA.toBase58()}`,
          );
          transaction.add(
            createAssociatedTokenAccountInstruction(
              solKeypair.publicKey,
              destATA,
              recipientPubkey,
              mintPubkey,
            ),
          );
        }
      }

      const amountRaw = BigInt(
        Math.floor(numAmount * Math.pow(10, config.decimals)),
      );

      transaction.add(
        createTransferInstruction(
          sourceATA.address,
          finalDestAddress,
          solKeypair.publicKey,
          amountRaw,
          [],
          TOKEN_PROGRAM_ID,
        ),
      );

      const txHash = await sendAndConfirmTransactionPolling(connection, transaction, [
        solKeypair,
      ]);

      console.log(`[OfframpTransfer] Solana transfer confirmed! TxHash: ${txHash}`);

      return {
        success: true,
        txHash,
        explorerUrl: getExplorerTxUrl("solana", txHash),
      };
    }

    // ── 4. Tron TRC-20 Transfer
    if (config.chain === "tron") {
      if (!userId || !config.address) {
        return { success: false, error: "Tron cash-outs need the user and token to be known." };
      }
      console.log(`[OfframpTransfer] Executing Tron transfer of ${amount} to ${depositAddress}`);
      const tronResult = await sendTronToken({
        userId,
        mnemonicOrPrivateKey: mnemonic,
        toAddress: depositAddress,
        amount: numAmount,
        token: config.address,
        symbol: normalizedAsset.split(":")[1].toUpperCase(),
      });

      return {
        success: tronResult.success,
        txHash: tronResult.txHash,
        explorerUrl: tronResult.explorerUrl,
        error: tronResult.error,
        txStatus: "CONFIRMED",
      };
    }

    return {
      success: false,
      error: `Unsupported chain for asset "${asset}".`,
    };
  } catch (err: any) {
    console.error("[OfframpTransfer] Error executing transfer:", err);
    return {
      success: false,
      error: err?.message || "Blockchain transfer failed.",
    };
  }
}

export interface OfframpAllowance {
  token: string;
  /** On-chain balance of the token being cashed out. */
  balance: number;
  /** What the gas sponsor takes in the token on top of the amount; 0 when the user pays their own gas. */
  fee: number;
  /** The most that can be cashed out: balance less fee. */
  max: number;
}

/** The wallet address that sends a cash-out of `asset`. */
export function offrampSenderAddress(
  asset: string,
  wallet: {
    address?: string;
    addresses?: { sol?: string; eth?: string; base?: string; trx?: string };
  },
): string {
  const chain = asset.toLowerCase().split(":")[0];
  if (chain === "solana") return wallet.addresses?.sol || "";
  if (chain === "tron") return wallet.addresses?.trx || "";
  return (
    wallet.addresses?.eth || wallet.addresses?.base || wallet.address || ""
  );
}

/**
 * Balance, sponsor fee and max for a cash-out, routed like executeOfframpTransfer.
 * Null where the token carries no fee (Stellar). Throws when a balance can't
 * be read, so an RPC outage is never mistaken for an empty wallet.
 */
export async function getOfframpAllowance(
  asset: string,
  owner: string,
  /** Tron bills earlier sponsored gas into the fee, so it needs the user. */
  userId?: string,
): Promise<OfframpAllowance | null> {
  const key = asset.toLowerCase().trim();
  const config = OFFRAMP_ASSETS[key];
  if (!config || !owner) return null;

  const token = (key.split(":")[1] || "").toUpperCase();
  let balanceRaw: bigint;
  let fee = 0;

  if (config.chain === "solana") {
    if (!config.mint) return null;
    const connection = new Connection(getSolanaRpcUrl(), "confirmed");
    const ownerKey = new PublicKey(owner);
    const ata = await getAssociatedTokenAddress(
      new PublicKey(config.mint),
      ownerKey,
      true,
    );
    const [lamports, ataInfo, sponsor] = await Promise.all([
      connection.getBalance(ownerKey),
      connection.getAccountInfo(ata),
      getSolanaSponsorKeypair(),
    ]);
    // SPL token account layout: the amount is a little-endian u64 at byte 64.
    balanceRaw = ataInfo
      ? new DataView(
          ataInfo.data.buffer,
          ataInfo.data.byteOffset,
          ataInfo.data.byteLength,
        ).getBigUint64(64, true)
      : BigInt(0);
    // Switch deposit addresses are single-use, so their token account always needs creating.
    const selfPaid =
      Number(lamports) >= SOLANA_MIN_GAS_SOL * 1e9 &&
      BigInt(lamports) >= SPL_ATA_RENT_LAMPORTS + SOLANA_TX_FEE_BUFFER_LAMPORTS;
    if (!selfPaid && sponsor) {
      fee = environment.FEE_USD_AMOUNT_SOLANA + ATA_RENT_SURCHARGE_USD;
    }
  } else if (config.chain === "base" || config.chain === "ethereum") {
    const isEthereum = config.chain === "ethereum";
    const client = createPublicClient({
      chain: isEthereum ? mainnet : base,
      transport: http(getRpcUrl(config.chain)),
    });
    const address = owner as `0x${string}`;
    const [wei, raw] = await Promise.all([
      client.getBalance({ address }),
      client.readContract({
        address: config.address as `0x${string}`,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [address],
      }),
    ]);
    // ERC20_ABI carries no stateMutability, so viem types the result as unknown.
    balanceRaw = raw as bigint;
    const sponsored =
      Number(wei) / 1e18 < EVM_MIN_GAS_ETH[config.chain] &&
      Boolean(getEvmSponsorAccount());
    // Sponsored USDT goes out without fee collection; USDC pays the flat sponsor fee.
    if (sponsored && token === "USDC") {
      fee = isEthereum ? getEthereumFeeAmount() : getBaseFeeAmount();
    }
  } else if (config.chain === "tron") {
    if (!config.address || !userId) return null;
    // Switch deposit addresses are single-use, so the quote assumes a new recipient.
    const quote = await quoteTronTokenSend({ userId, owner, token: config.address });
    balanceRaw = quote?.balanceRaw ?? BigInt(0);
    fee = quote?.sponsored ? Number(quote.feeRaw) / 10 ** config.decimals : 0;
  } else {
    return null;
  }

  // Raw units, as the transfer and the sponsor's balance check count them.
  const unit = 10 ** config.decimals;
  const maxRaw = balanceRaw - BigInt(Math.round(fee * unit));
  return {
    token,
    balance: Number(balanceRaw) / unit,
    fee,
    max: maxRaw > BigInt(0) ? Number(maxRaw) / unit : 0,
  };
}

/** The message for a cash-out larger than `max`. */
export function describeOfframpShortfall({
  token,
  balance,
  fee,
  max,
}: OfframpAllowance): string {
  return fee > 0
    ? `Insufficient ${token} balance. A ${fee} ${token} network fee is added to this cash-out, so you can send up to ${max} ${token}.`
    : `Insufficient ${token} balance. You have ${balance} ${token}.`;
}
