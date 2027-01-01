/**
 * lib/services/chat-execution.ts
 *
 * Streamlined execution service for on-chain and fiat transactions initiated in AI Chat:
 * - Swaps (Soroswap Stellar)
 * - Cross-Chain Bridge (Circle CCTP v2)
 * - Savings (Defindex / Soroban)
 * - Transfers (Stellar, EVM, Solana via transfer-service)
 * - Offramp (Switch / Centiiv crypto-to-fiat via executeOfframpTransfer)
 */

import { type IWallet } from "@/models/Wallet";
import { User } from "@/models/User";
import { decryptMnemonic } from "@/lib/crypto";
import { executeStellarSwap } from "@/lib/execution/stellar-swap";
import { executeBridge } from "@/lib/execution/bridge-execute";
import {
  createSavingsPlanExecution,
  depositSavingsExecution,
  withdrawSavingsExecution,
} from "@/lib/services/savings-execution";
import { CONTRACT_ADDRESSES } from "@/lib/blockchain";
import { isTronAddress } from "@/lib/chains/tron/address";
import { getTronOwedRaw, sendTronToken } from "@/lib/chains/tron/sponsor";
import { isGasSponsorshipUnavailableError } from "@/lib/chains/gas-sponsorship";
import { executeTronNativeTransfer } from "@/lib/chains/tron/transfer";
import {
  resolveChainPrivateKey,
  sendEvm,
  sendSolana,
  sendStellar,
} from "@/lib/chains/transfer-service";
import {
  describeOfframpShortfall,
  executeOfframpTransfer,
  getOfframpAllowance,
  offrampSenderAddress,
} from "@/lib/chains/offramp-transfer";
import { SwitchService } from "@/lib/switch";
import { environment } from "@/lib/environment";
import {
  getActiveAellaNgnAccount,
  PayoutUnconfirmedError,
  withdrawAellaNgnFiat,
} from "@/lib/functions/aellaFunctions";
import { createCentiivOnramp } from "@/lib/functions/centiivFunctions";
import {
  calculateNgnWithdrawalFee,
  NGN_WITHDRAWALS_PAUSED_MESSAGE,
} from "@/lib/ngn-account";
import { invalidateBalanceCache } from "@/lib/wallet-balances";
import { captureRequestAuditContext } from "@/lib/audit/request-context";
import {
  createTransactionRecord,
  describeCashOutsInFlight,
  findCashOutsAtLimit,
  findRampTransactionByReference,
  updateTransactionByReference,
} from "@/lib/functions/transactionFunctions";
import { ALREADY_SUBMITTED } from "@/lib/chat";
import { AGENT_REPLIES_TEXT } from "@/lib/i18n/agent-replies";
import { AGENT_CARDS_TEXT } from "@/lib/i18n/agent-cards";
import { DEFAULT_LOCALE, LOCALE_CODES, type Locale } from "@/lib/i18n/locales";
import { updateWalletById } from "@/lib/functions/walletFunctions";
import { logUserActivity, trackRecent } from "@/lib/functions/userFunctions";
import { createNotification } from "@/lib/functions/notificationFunctions";
import {
  assertDailyTransactionLimit,
  isLimitError,
} from "@/lib/functions/transactionLimitFunctions";
import { formatOneLineError } from "@/lib/utils/api-best-practices";

/** The bridge card's fee row, in whatever language the card was written. */
function isBridgeFeeLead(lead?: string): boolean {
  const text = lead?.trim().toLowerCase();
  return (
    !!text &&
    LOCALE_CODES.some(
      (code) =>
        text.includes(AGENT_CARDS_TEXT[code].bridge.fee.trim().toLowerCase()),
    )
  );
}

export interface ChatExecutionResult {
  ok: boolean;
  error?: string;
  status?: number;
  /** The card must not run again even though this attempt failed: money may have moved, or its order closed. */
  consumed?: boolean;
  receiptCardData?: any;
  txHash?: string;
  explorerUrl?: string;
  assistantSummary?: string;
}

/**
 * Decrypts wallet mnemonic using PIN with error suppression
 */
function decryptWalletPhrase(wallet: IWallet, pin: string): string | null {
  if (!wallet?.encryptedMnemonic || !pin) return null;
  try {
    return decryptMnemonic(wallet.encryptedMnemonic, wallet.iv, wallet.salt, pin);
  } catch {
    return null;
  }
}

/**
 * Shared helper: Records on-chain transfer in DB, updates wallet, logs activity, and returns standard receipt card.
 */
async function recordTransferSuccess(params: {
  userId: string;
  walletId: string;
  sessionId: string;
  messageId?: string;
  chain: "stellar" | "solana" | "base" | "eth" | "ethereum" | "tron" | "fiat";
  network: "mainnet" | "testnet";
  fromAddress: string;
  toAddress: string;
  amount: string;
  token: string;
  amountInUsd?: number;
  txHash: string;
  explorerUrl: string;
  fee: string;
  networkLabel: string;
  req?: Request;
  locale?: Locale;
}): Promise<ChatExecutionResult> {
  const {
    userId,
    walletId,
    sessionId,
    messageId,
    chain,
    network,
    fromAddress,
    toAddress,
    amount,
    token,
    amountInUsd,
    txHash,
    explorerUrl,
    fee,
    networkLabel,
    req,
    locale = DEFAULT_LOCALE,
  } = params;
  const text = AGENT_REPLIES_TEXT[locale];

  captureRequestAuditContext({ req })
    .then((audit) =>
      createTransactionRecord(
        {
          userId,
          walletId,
          sessionId,
          messageId,
          type: "TRANSFER",
          status: "CONFIRMED",
          chain,
          network,
          fromAddress,
          toAddress,
          amount,
          token,
          amountInUsd,
          txHash,
          explorerUrl,
        },
        { audit },
      ),
    )
    .catch(() => {});

  updateWalletById(walletId, { lastUsedAt: new Date() }).catch(() => {});

  logUserActivity({
    userId,
    action: "TRANSFER_SENT",
    details: {
      recipient: toAddress,
      amount,
      token,
      chain,
      network,
      txHash,
    },
    req,
  }).catch(() => {});

  createNotification({
    userId,
    tab: "transactions",
    title: "Transfer Sent",
    body: `Sent ${amount} ${token} to ${toAddress.slice(0, 4)}...${toAddress.slice(-4)} (${networkLabel}).`,
    type: "TRANSFER_SENT",
  }).catch(() => null);

  trackRecent(userId, {
    type: "wallet",
    name: `${toAddress.slice(0, 4)}...${toAddress.slice(-4)}`,
    identifier: toAddress,
    details: {
      walletAddress: toAddress,
      chain,
      network,
    },
  }).catch(() => {});

  const receiptCardData = {
    title: text.receipt.title.transfer,
    status: text.receipt.status.successful,
    balance: {
      caption: text.receipt.caption.sent,
      value: amount,
      badge: token,
    },
    stats: [
      { lead: text.receipt.lead.recipient, value: `${toAddress.slice(0, 4)}...${toAddress.slice(-4)}` },
      { lead: text.receipt.lead.network, value: networkLabel },
      { lead: text.receipt.lead.networkFee, value: fee },
    ],
    txHash,
    explorerUrl,
  };

  return {
    ok: true,
    receiptCardData,
    txHash,
    explorerUrl,
    assistantSummary: text.done.transfer,
  };
}

/**
 * Executes a DEX token swap proposed in chat
 */
export async function executeChatSwap(params: {
  wallet: IWallet;
  pin: string;
  effectiveCardData: any;
  txParams: any;
  userId: string;
  sessionId: string;
  messageId?: string;
  req?: Request;
  locale?: Locale;
}): Promise<ChatExecutionResult> {
  const { wallet, pin, effectiveCardData, txParams, userId, sessionId, messageId, req, locale = DEFAULT_LOCALE } = params;
  const text = AGENT_REPLIES_TEXT[locale];

  const payVal = effectiveCardData?.pay?.value || txParams?.fromAmount || "0";
  const payBadge = effectiveCardData?.pay?.badge || txParams?.fromToken || "XLM";
  const receiveVal = effectiveCardData?.receive?.value || txParams?.toAmount || "0";
  const receiveBadge = effectiveCardData?.receive?.badge || txParams?.toToken || "USDC";
  const protocolName = txParams?.protocol || effectiveCardData?._rawQuote?.protocol || "Soroswap";
  const network = txParams?.network || "mainnet";
  const rawQuote = effectiveCardData?._rawQuote;

  if (!wallet.encryptedMnemonic || !pin) {
    return { ok: false, error: "Wallet mnemonic or PIN missing", status: 400 };
  }

  const swapResult = await executeStellarSwap({
    wallet,
    pin,
    rawQuote: rawQuote || {},
    network,
    fromToken: payBadge,
    toToken: receiveBadge,
    fromAmount: payVal,
    toAmount: receiveVal,
    userId,
    sessionId,
    messageId,
  });

  if (!swapResult.ok) {
    return { ok: false, error: swapResult.error, status: swapResult.status };
  }

  const { txHash, explorerUrl } = swapResult;

  logUserActivity({
    userId,
    action: "SWAP_EXECUTED",
    details: {
      fromToken: payBadge,
      toToken: receiveBadge,
      fromAmount: payVal,
      toAmount: receiveVal,
      protocol: protocolName,
      txHash,
    },
    req,
  }).catch(() => {});

  const receiptCardData = {
    title: text.receipt.title.swap,
    status: text.receipt.status.successful,
    balance: {
      caption: text.receipt.caption.received,
      value: receiveVal,
      badge: receiveBadge,
    },
    stats: [
      { lead: text.receipt.lead.paid, value: `- ${payVal} ${payBadge}` },
      { lead: text.receipt.lead.received, value: `+ ${receiveVal} ${receiveBadge}` },
      { lead: text.receipt.lead.networkFee, value: "0.00001 XLM" },
    ],
    txHash,
    explorerUrl,
  };

  return {
    ok: true,
    receiptCardData,
    txHash,
    explorerUrl,
    assistantSummary: text.done.swap,
  };
}

/**
 * Executes a cross-chain bridge transfer proposed in chat
 */
export async function executeChatBridge(params: {
  wallet: IWallet;
  pin: string;
  effectiveCardData: any;
  txParams: any;
  userId: string;
  req?: Request;
  locale?: Locale;
}): Promise<ChatExecutionResult> {
  const { wallet, pin, effectiveCardData, txParams, userId, req, locale = DEFAULT_LOCALE } = params;
  const text = AGENT_REPLIES_TEXT[locale];

  const fromAmount = effectiveCardData?.pay?.value || txParams?.fromAmount || "0";
  const fromToken = effectiveCardData?.pay?.badge || txParams?.fromToken || "USDC";
  const rawFromChain = String(txParams?.fromChain || effectiveCardData?.pay?.chain || "stellar").toLowerCase();

  const toAmount = effectiveCardData?.receive?.value || txParams?.toAmount || fromAmount;
  const toToken = effectiveCardData?.receive?.badge || txParams?.toToken || "USDC";
  const rawToChain = String(txParams?.toChain || effectiveCardData?.receive?.chain || "base").toLowerCase();

  const normalizeChain = (c: string): "stellar" | "base" | "ethereum" | "solana" => {
    if (c.includes("sol")) return "solana";
    if (c.includes("eth")) return "ethereum";
    if (c.includes("base")) return "base";
    return "stellar";
  };

  const fromChain = normalizeChain(rawFromChain);
  const toChain = normalizeChain(rawToChain);

  const fee =
    txParams?.fee ||
    effectiveCardData?.stats?.find((s: any) => isBridgeFeeLead(s.lead))?.value ||
    (fromChain === "stellar" ? "Sponsored" : "0.00");

  const transferType = (txParams?.transferType as "standard" | "fast") || "fast";

  const defaultRecipient =
    toChain === "stellar"
      ? wallet.addresses?.xlm || wallet.address
      : toChain === "solana"
        ? wallet.addresses?.sol || ""
        : wallet.addresses?.base || wallet.addresses?.eth || wallet.address;

  const recipientAddress = txParams?.recipientAddress || defaultRecipient;

  if (!recipientAddress) {
    return { ok: false, error: "Recipient address is required", status: 400 };
  }

  const bridgeResult = await executeBridge({
    wallet,
    pin,
    fromChain,
    toChain,
    amount: fromAmount,
    toAmount,
    recipientAddress,
    transferType,
    fee,
    userId,
  });

  if (!bridgeResult.ok) {
    return { ok: false, error: bridgeResult.error, status: bridgeResult.status || 400 };
  }

  const { txHash, explorerUrl } = bridgeResult;

  updateWalletById(wallet._id, { lastUsedAt: new Date() }).catch(() => {});

  logUserActivity({
    userId,
    action: "BRIDGE_EXECUTED",
    details: {
      fromChain: bridgeResult.fromChain,
      toChain: bridgeResult.toChain,
      amount: fromAmount,
      toAmount,
      txHash,
      recipientAddress,
    },
    req,
  }).catch(() => {});

  createNotification({
    userId,
    tab: "transactions",
    title: "Bridge Initiated",
    body: `Bridging ${fromAmount} USDC from ${bridgeResult.fromChain} to ${bridgeResult.toChain}.`,
    type: "BRIDGE_INITIATED",
  }).catch(() => null);

  const receiptCardData = {
    title: text.receipt.title.bridge,
    status: text.receipt.status.initiated,
    balance: {
      caption: text.receipt.caption.bridged,
      value: toAmount,
      badge: toToken,
    },
    stats: [
      { lead: text.receipt.lead.sent, value: `- ${fromAmount} ${fromToken} (${bridgeResult.fromChain})` },
      { lead: text.receipt.lead.received, value: `+ ${toAmount} ${toToken} (${bridgeResult.toChain})` },
      { lead: text.receipt.lead.fee, value: fee === "0.00" ? "0.00 USDC" : fee },
      {
        lead: text.receipt.lead.recipient,
        value: recipientAddress
          ? `${recipientAddress.slice(0, 6)}...${recipientAddress.slice(-6)}`
          : text.receipt.value.wallet,
      },
    ],
    txHash: txHash || undefined,
    explorerUrl: explorerUrl || undefined,
  };

  return {
    ok: true,
    receiptCardData,
    txHash,
    explorerUrl,
    assistantSummary: text.done.bridge,
  };
}

/**
 * Executes a savings plan creation, deposit, or withdrawal proposed in chat
 */
export async function executeChatSavings(params: {
  type: "savings_create" | "savings_deposit" | "savings_withdraw";
  wallet: IWallet;
  pin: string;
  txParams: any;
  userId: string;
  locale?: Locale;
}): Promise<ChatExecutionResult> {
  const { type, wallet, pin, txParams, userId, locale = DEFAULT_LOCALE } = params;
  const text = AGENT_REPLIES_TEXT[locale];

  if (type === "savings_create") {
    const { name: goalName, category, targetAmount, durationDays, depositAmount } = txParams;
    const res = await createSavingsPlanExecution({
      wallet,
      pin,
      userId,
      name: goalName || "Savings Goal",
      category,
      targetAmount: targetAmount ? Number(targetAmount) : undefined,
      durationDays: durationDays ? Number(durationDays) : undefined,
      depositAmount: depositAmount ? Number(depositAmount) : undefined,
    });
    if (!res.ok) return { ok: false, error: res.error, status: 400 };

    return {
      ok: true,
      receiptCardData: {
        title: text.receipt.title.savingsCreated,
        status: text.receipt.status.successful,
        balance: {
          caption: text.receipt.caption.target,
          value: targetAmount,
          badge: "USDC",
        },
        stats: [
          { lead: text.receipt.lead.goalName, value: goalName },
          { lead: text.receipt.lead.duration, value: text.receipt.value.days(durationDays) },
          { lead: text.receipt.lead.initialDeposit, value: depositAmount ? `${depositAmount} USDC` : "0 USDC" },
        ],
      },
      assistantSummary: text.done.savingsCreated(goalName),
    };
  }

  if (type === "savings_deposit") {
    const { planId, amount, name: goalName } = txParams;
    const res = await depositSavingsExecution({
      wallet,
      pin,
      userId,
      planId,
      amount,
    });
    if (!res.ok) return { ok: false, error: res.error, status: 400 };

    return {
      ok: true,
      receiptCardData: {
        title: text.receipt.title.savingsDeposit,
        status: text.receipt.status.successful,
        balance: {
          caption: text.receipt.caption.deposited,
          value: amount,
          badge: "USDC",
        },
        stats: [
          { lead: text.receipt.lead.plan, value: goalName || text.receipt.value.savingsGoal },
          { lead: text.receipt.lead.amount, value: `${amount} USDC` },
        ],
      },
      assistantSummary: text.done.savingsDeposited(amount, goalName || text.done.savingsFallback),
    };
  }

  // savings_withdraw
  const { planId, amount, name: goalName } = txParams;
  const res = await withdrawSavingsExecution({
    wallet,
    pin,
    userId,
    planId,
    amount,
  });
  if (!res.ok) return { ok: false, error: res.error, status: 400 };

  return {
    ok: true,
    receiptCardData: {
      title: text.receipt.title.savingsWithdrawal,
      status: text.receipt.status.successful,
      balance: {
        caption: text.receipt.caption.withdrawn,
        value: amount,
        badge: "USDC",
      },
      stats: [
        { lead: text.receipt.lead.plan, value: goalName || text.receipt.value.savingsGoal },
        { lead: text.receipt.lead.amount, value: `${amount} USDC` },
      ],
    },
    assistantSummary: text.done.savingsWithdrawn(amount, goalName || text.done.savingsFallback),
  };
}

/**
 * Executes a direct crypto transfer proposed in chat (delegating to transfer-service)
 */
export async function executeChatTransfer(params: {
  wallet: IWallet;
  pin: string;
  txParams: any;
  userId: string;
  sessionId: string;
  messageId?: string;
  req?: Request;
  locale?: Locale;
}): Promise<ChatExecutionResult> {
  const { wallet, pin, txParams, userId, sessionId, messageId, req, locale = DEFAULT_LOCALE } = params;
  const text = AGENT_REPLIES_TEXT[locale];

  const amount = String(txParams?.amount || "0");
  const token = (txParams?.token || "XLM").toUpperCase();
  let recipient = String(txParams?.recipient || "").trim();
  const network = (txParams?.network || "mainnet") as "testnet" | "mainnet";
  const paramChain = (txParams?.chain || "").toLowerCase();

  // Enforce daily transaction limit
  let amountInUsd: number | undefined;
  try {
    const limitCheck = await assertDailyTransactionLimit({
      userId,
      amount,
      tokenOrCurrency: token,
    });
    amountInUsd = limitCheck.amountInUsd;
  } catch (limitErr: any) {
    if (isLimitError(limitErr)) {
      return { ok: false, error: limitErr.message, status: 400 };
    }
    throw limitErr;
  }

  let cleanRecipient = recipient.trim();
  if (cleanRecipient.includes(":")) {
    cleanRecipient = cleanRecipient.split(":")[1];
  }
  if (
    (cleanRecipient.startsWith("G") || cleanRecipient.startsWith("g")) &&
    cleanRecipient.length === 56
  ) {
    cleanRecipient = cleanRecipient.toUpperCase();
  }
  recipient = cleanRecipient;

  const isEvmDest = recipient.startsWith("0x") && recipient.length === 42;
  const isStellarDest = recipient.startsWith("G") && recipient.length === 56;
  const isTronDest = isTronAddress(recipient);
  const isSolanaDest =
    !isEvmDest &&
    !isStellarDest &&
    !isTronDest &&
    recipient.length >= 32 &&
    recipient.length <= 44 &&
    !recipient.includes(" ");

  if (!isEvmDest && !isStellarDest && !isTronDest && !isSolanaDest) {
    if (/^\d{10}$/.test(recipient)) {
      return {
        ok: false,
        error: `"${recipient}" appears to be a 10-digit bank account number. To send money to a bank account, please use cash out with your bank name.`,
        status: 400,
      };
    }
    return {
      ok: false,
      error: text.error.invalidRecipient,
      status: 400,
    };
  }

  const phrase = decryptWalletPhrase(wallet, pin);
  if (!phrase) {
    return { ok: false, error: "Incorrect PIN or wallet secret missing.", status: 401 };
  }

  try {
    if (isTronDest) {
      if (token === "TRX" && (await getTronOwedRaw(userId)) > BigInt(0)) {
        return {
          ok: false,
          error: text.error.tronFeeUnpaid,
          status: 400,
        };
      }
      const tronRes =
        token === "TRX"
          ? await executeTronNativeTransfer({
              mnemonicOrPrivateKey: phrase,
              toAddress: recipient,
              amount,
            })
          : await sendTronToken({
              userId,
              mnemonicOrPrivateKey: phrase,
              toAddress: recipient,
              amount,
              token: CONTRACT_ADDRESSES.tron.mainnet.USDT.address,
              symbol: token,
            });

      if (!tronRes.success || !tronRes.txHash) {
        return {
          ok: false,
          error: tronRes.error || "Tron transfer failed.",
          status: 400,
        };
      }

      return await recordTransferSuccess({
        userId,
        walletId: wallet._id,
        sessionId,
        messageId,
        chain: "tron",
        network: "mainnet",
        fromAddress: wallet.addresses?.trx || "",
        toAddress: recipient,
        amount,
        token,
        amountInUsd,
        txHash: tronRes.txHash,
        explorerUrl:
          tronRes.explorerUrl ||
          `https://tronscan.org/#/transaction/${tronRes.txHash}`,
        fee: tronRes.feePaid || "0.00",
        networkLabel: "Tron",
        req,
        locale,
      });
    }

    if (isEvmDest) {
      const targetChain: "base" | "eth" =
        paramChain === "ethereum" || paramChain === "eth" || token === "USDT" ? "eth" : "base";
      const privateKey = await resolveChainPrivateKey(phrase, targetChain);
      const evmRes = await sendEvm({
        privateKey,
        destination: recipient,
        amount,
        asset: token,
        chain: targetChain,
      });

      return await recordTransferSuccess({
        userId,
        walletId: wallet._id,
        sessionId,
        messageId,
        chain: targetChain,
        network: "mainnet",
        fromAddress: evmRes.fromAddress,
        toAddress: recipient,
        amount,
        token,
        amountInUsd,
        txHash: evmRes.txHash,
        explorerUrl: evmRes.explorerUrl,
        fee: "0.00",
        networkLabel: targetChain === "eth" ? "Ethereum" : "Base",
        req,
        locale,
      });
    }

    if (isSolanaDest) {
      const privateKey = await resolveChainPrivateKey(phrase, "solana");
      const solRes = await sendSolana({
        privateKey,
        destination: recipient,
        amount,
        asset: token,
      });

      return await recordTransferSuccess({
        userId,
        walletId: wallet._id,
        sessionId,
        messageId,
        chain: "solana",
        network,
        fromAddress: solRes.fromAddress,
        toAddress: recipient,
        amount,
        token,
        amountInUsd,
        txHash: solRes.txHash,
        explorerUrl: solRes.explorerUrl,
        fee: "0.000005 SOL",
        networkLabel: "Solana",
        req,
        locale,
      });
    }

    // Default to Stellar
    const privateKey = await resolveChainPrivateKey(phrase, "stellar");
    const stellarRes = await sendStellar({
      privateKey,
      destination: recipient,
      amount,
      asset: token,
      network,
    });

    return await recordTransferSuccess({
      userId,
      walletId: wallet._id,
      sessionId,
      messageId,
      chain: "stellar",
      network,
      fromAddress: stellarRes.fromAddress,
      toAddress: recipient,
      amount,
      token,
      amountInUsd,
      txHash: stellarRes.txHash,
      explorerUrl: stellarRes.explorerUrl,
      fee: "0.00001 XLM",
      networkLabel: "Stellar",
      req,
      locale,
    });
  } catch (err: any) {
    if (isGasSponsorshipUnavailableError(err)) {
      return {
        ok: false,
        error: err.message,
        status: 503,
      };
    }
    console.error(`[Chat] Transfer failed: ${formatOneLineError(err)}`);
    return {
      ok: false,
      error: err?.message || "Failed to process transfer",
      status: 500,
    };
  }
}

/**
 * Executes a crypto-to-fiat bank offramp proposed in chat (delegating to executeOfframpTransfer)
 */
export async function executeChatOfframp(params: {
  wallet: IWallet;
  pin: string;
  effectiveCardData: any;
  txParams: any;
  userId: string;
  req?: Request;
  locale?: Locale;
}): Promise<ChatExecutionResult> {
  const { wallet, pin, effectiveCardData, txParams, userId, req, locale = DEFAULT_LOCALE } = params;
  const text = AGENT_REPLIES_TEXT[locale];

  const cryptoAmount = effectiveCardData?.cryptoAmount || txParams?.cryptoAmount || "0";
  const cryptoToken = effectiveCardData?.cryptoToken || txParams?.cryptoToken || "USDC";
  const fiatAmount = effectiveCardData?.fiatAmount || txParams?.fiatAmount || "0";
  const bankName = effectiveCardData?.bankName || txParams?.bankName || "";
  const accountName = effectiveCardData?.accountName || txParams?.holderName || txParams?.accountName || "";
  const accountNumber = effectiveCardData?.accountNumber || txParams?.accountNumber || "";
  const depositAddress = effectiveCardData?.depositAddress || txParams?.depositAddress || "";
  const reference = effectiveCardData?.reference || txParams?.reference || "";
  const rawAsset = (effectiveCardData?.asset || txParams?.asset || "").trim();

  if (!depositAddress) {
    return { ok: false, error: text.error.depositAddressMissing, status: 400 };
  }

  // A provider order takes one deposit. A second one to the same address is never paid out.
  if (reference) {
    const order = await findRampTransactionByReference(userId, reference);
    if (order?.txHash && order.txHash !== reference) {
      return { ok: false, consumed: true, error: ALREADY_SUBMITTED, status: 409 };
    }
    if (order && order.status !== "PENDING") {
      return {
        ok: false,
        consumed: true,
        error: "This withdrawal quote expired. Ask for a new one.",
        status: 409,
      };
    }
  }

  // A draft made before the limit was reached waits for a cash-out to land; the card stays usable
  const inFlight = await findCashOutsAtLimit(userId);
  if (inFlight) {
    return { ok: false, error: describeCashOutsInFlight(inFlight), status: 409 };
  }

  // Enforce daily transaction limit
  const outboundAmount = Number(cryptoAmount) || Number(fiatAmount) || 0;
  const outboundCurrency = Number(cryptoAmount) > 0 ? cryptoToken : "NGN";
  let offrampAmountInUsd: number | undefined;
  try {
    const limitRes = await assertDailyTransactionLimit({
      userId,
      amount: outboundAmount,
      tokenOrCurrency: outboundCurrency,
    });
    offrampAmountInUsd = limitRes.amountInUsd;
  } catch (limitErr: any) {
    if (isLimitError(limitErr)) {
      return { ok: false, error: limitErr.message, status: 400 };
    }
    throw limitErr;
  }

  // Nothing has been sent yet, so an order the fee no longer fits is closed as Failed instead of left Pending
  const allowance = await getOfframpAllowance(
    rawAsset,
    offrampSenderAddress(rawAsset, wallet),
    userId,
  ).catch((err) => {
    console.warn(`[Chat] Offramp allowance check skipped: ${formatOneLineError(err)}`);
    return null;
  });
  if (allowance && Number(cryptoAmount) > allowance.max) {
    const error = describeOfframpShortfall(allowance);
    if (reference) {
      await updateTransactionByReference(reference, { status: "FAILED", errorMessage: error }).catch(
        (dbErr) => console.warn(`[Chat] Offramp record update notice: ${formatOneLineError(dbErr)}`),
      );
    }
    return { ok: false, consumed: true, error, status: 400 };
  }

  const phrase = decryptWalletPhrase(wallet, pin);
  if (!phrase) {
    return { ok: false, error: "Incorrect PIN or wallet secret missing.", status: 401 };
  }

  // Directly delegate to executeOfframpTransfer (handles EVM, Solana, Stellar, Tron)
  const transferResult = await executeOfframpTransfer({
    mnemonic: phrase,
    asset: rawAsset,
    depositAddress,
    amount: cryptoAmount,
    userId,
  });

  if (!transferResult.success || !transferResult.txHash) {
    // A send can fail after broadcast (e.g. a confirmation timeout) and still land, so this order is not retried.
    return {
      ok: false,
      consumed: true,
      error: transferResult.error || text.error.onchainFailed,
      status: 400,
    };
  }

  const { txHash, explorerUrl } = transferResult;
  const isStellar =
    rawAsset.toLowerCase().includes("stellar") ||
    (depositAddress.startsWith("G") && depositAddress.length === 56);

  if (!isStellar && reference) {
    SwitchService.confirmPayment(reference, txHash).catch((switchErr) => {
      console.warn(`[Chat] Switch confirmPayment notice: ${formatOneLineError(switchErr)}`);
    });
  }

  // Awaited so the order guard above sees this hash before any later confirm.
  if (reference) {
    await updateTransactionByReference(reference, {
      status: "PENDING",
      amountInUsd: offrampAmountInUsd,
      txHash,
      explorerUrl,
    }).catch((dbErr) =>
      console.warn(`[Chat] Offramp record update notice: ${formatOneLineError(dbErr)}`),
    );
  }

  updateWalletById(wallet._id, { lastUsedAt: new Date() }).catch(() => {});

  logUserActivity({
    userId,
    action: "OFFRAMP_INITIATED",
    details: {
      reference,
      cryptoAmount,
      cryptoToken,
      fiatAmount,
      bankName,
      accountNumber,
      txHash,
    },
    req,
  }).catch(() => {});

  trackRecent(userId, {
    type: "bank",
    name: accountName || bankName || "Bank Account",
    identifier: `${effectiveCardData?.bankCode || txParams?.bankCode || bankName}:${accountNumber}`,
    details: {
      accountNumber,
      accountName,
      bankName,
      bankCode: effectiveCardData?.bankCode || txParams?.bankCode,
      country: "Nigeria",
      currency: "NGN",
    },
  }).catch(() => {});

  const receiptCardData = {
    title: text.receipt.title.withdrawal,
    status: text.receipt.status.processing,
    balance: {
      caption: text.receipt.caption.processing,
      value: Number(fiatAmount).toLocaleString(),
      badge: "NGN",
    },
    stats: [
      { lead: text.receipt.lead.bank, value: bankName },
      { lead: text.receipt.lead.accountName, value: accountName },
      {
        lead: text.receipt.lead.accountNo,
        value:
          accountNumber.length === 10
            ? `${accountNumber.slice(0, 3)}****${accountNumber.slice(-3)}`
            : accountNumber,
      },
      { lead: text.receipt.lead.assetWithdrawn, value: cryptoAmount, badge: cryptoToken },
      {
        lead: text.receipt.lead.time,
        value: new Date().toLocaleTimeString("en-US", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Africa/Lagos",
        }),
        at: new Date().toISOString(),
      },
    ],
  };

  return {
    ok: true,
    receiptCardData,
    txHash,
    explorerUrl,
    assistantSummary: text.done.withdrawal(bankName || text.done.bankFallback),
  };
}

/**
 * Executes a PIN-authorized on-ramp paid directly from the user's Jumpa Naira account (Aella).
 * Supports both standard stablecoin on-ramps (`onramp_aella` via Switch/Centiiv)
 * and custom XLM on-ramps (`onramp_aella_custom` via Centiiv + Treasury fulfillment).
 */
export async function executeChatAellaOnramp(params: {
  wallet: IWallet;
  txParams: Record<string, any>;
  userId: string;
  sessionId: string;
  messageId?: string;
  req?: Request;
  locale?: Locale;
}): Promise<ChatExecutionResult> {
  const { wallet, txParams, userId, sessionId, messageId, req, locale = DEFAULT_LOCALE } = params;
  const text = AGENT_REPLIES_TEXT[locale];

  if (environment.NGN_WITHDRAWALS_PAUSED) {
    return {
      ok: false,
      error: NGN_WITHDRAWALS_PAUSED_MESSAGE,
      status: 423,
    };
  }

  const isCustom = txParams?.type === "onramp_aella_custom";
  const asset = String(txParams?.asset || "base:usdc");
  const cryptoToken = String(
    txParams?.cryptoToken || asset.split(":")[1]?.toUpperCase() || "USDC",
  ).toUpperCase();
  const walletAddress = String(txParams?.walletAddress || wallet.address || "");
  const isStellar = isCustom || asset.toLowerCase().includes("stellar");

  let fiatAmount = Math.round(Number(txParams?.fiatAmount || 0));
  if (!(fiatAmount > 0)) {
    return { ok: false, error: "Invalid Naira amount.", status: 400 };
  }

  // Re-verify live Jumpa Naira balance before initiating any provider order
  const aellaAccount = await getActiveAellaNgnAccount(userId);
  const fee = calculateNgnWithdrawalFee(fiatAmount);
  const totalRequired = fiatAmount + fee;

  if (!aellaAccount || aellaAccount.balance < totalRequired) {
    const avail = aellaAccount?.balance ?? 0;
    return {
      ok: false,
      error: `Insufficient Jumpa Naira account balance. You need ₦${totalRequired.toLocaleString("en-NG")} (includes ₦${fee.toLocaleString("en-NG")} transfer fee), available: ₦${avail.toLocaleString("en-NG")}.`,
      status: 400,
    };
  }

  // 1. Initiate live provider deposit order
  let deposit: {
    bank_name: string;
    bank_code?: string;
    account_name: string;
    account_number: string;
  };
  let reference: string;
  let destinationAmount = String(txParams?.cryptoAmount || "0");
  let providerName: "switch" | "centiiv";

  try {
    if (isCustom || isStellar) {
      const userDoc = await User.findOne({
        $or: [{ _id: userId }, { id: userId }],
      })
        .lean<{ name?: string; email?: string; phone?: string; phoneNumber?: string } | null>()
        .catch(() => null);
      const senderName =
        String(txParams?.userName || userDoc?.name || aellaAccount.accountName || "Jumpa User").trim() ||
        "Jumpa User";
      const senderEmail =
        String(txParams?.userEmail || userDoc?.email || "user@jumpa.cash").trim() ||
        "user@jumpa.cash";
      const senderPhone =
        String(userDoc?.phone || userDoc?.phoneNumber || "0000000000").trim() ||
        "0000000000";

      providerName = "centiiv";
      if (isCustom) {
        const treasuryAddress = String(txParams?.treasuryAddress || "");
        if (!treasuryAddress) {
          return {
            ok: false,
            error: text.error.treasuryMissing,
            status: 500,
          };
        }
        const res = await createCentiivOnramp({
          fiatAmount,
          destinationAddress: treasuryAddress,
          senderName,
          senderEmail,
          senderPhone,
          userId,
        });
        reference = res.id;
        deposit = {
          bank_name: res.temporaryWallet?.bankName || "",
          bank_code: res.temporaryWallet?.bankCode || "",
          account_name: res.temporaryWallet?.accountName || "",
          account_number: res.temporaryWallet?.accountNumber || "",
        };
      } else {
        const res = await createCentiivOnramp({
          fiatAmount,
          destinationAddress: walletAddress,
          senderName,
          senderEmail,
          senderPhone,
          userId,
        });
        reference = res.id;
        deposit = {
          bank_name: res.temporaryWallet?.bankName || "",
          bank_code: res.temporaryWallet?.bankCode || "",
          account_name: res.temporaryWallet?.accountName || "",
          account_number: res.temporaryWallet?.accountNumber || "",
        };
      }
    } else {
      providerName = "switch";
      const useExactCryptoOutput = Boolean(txParams?.useExactCryptoOutput);
      const cleanCrypto = Number(txParams?.cleanCrypto || 0);
      const result = await SwitchService.initiateOnRamp(
        useExactCryptoOutput && cleanCrypto > 0 ? cleanCrypto : fiatAmount,
        asset,
        walletAddress,
        useExactCryptoOutput ? { exactOutput: true } : undefined,
      );
      if (!result.success || !result.data) {
        return {
          ok: false,
          error: result.message || text.error.conversionNotStarted,
          status: result.status || 400,
        };
      }
      deposit = result.data.deposit;
      reference = result.data.reference;
      destinationAmount = String(result.data.destination.amount);
      if (useExactCryptoOutput) {
        const quotedFiat =
          result.data.deposit?.amount ?? result.data.source?.amount;
        if (typeof quotedFiat === "number" && quotedFiat > 0) {
          fiatAmount = Math.round(quotedFiat);
        }
      }
    }
  } catch (initErr: any) {
    return {
      ok: false,
      error: initErr?.message || text.error.conversionFailed,
      status: 502,
    };
  }

  // 2. Record PENDING ONRAMP transaction in MongoDB
  const rawChain = (asset.split(":")[0] || "base").toLowerCase();
  const txChain = (
    rawChain === "ethereum"
      ? "eth"
      : rawChain === "solana" ||
          rawChain === "stellar" ||
          rawChain === "tron" ||
          rawChain === "base"
        ? rawChain
        : "base"
  ) as "stellar" | "solana" | "base" | "eth" | "tron";

  await createTransactionRecord(
    {
      userId,
      walletId: wallet._id,
      sessionId,
      messageId,
      type: "ONRAMP",
      status: "PENDING",
      chain: isCustom ? "stellar" : txChain,
      network: "mainnet",
      fromAddress:
        providerName === "centiiv" ? "CENTIIV_NGN_BANK" : "SWITCH_NGN_BANK",
      toAddress: walletAddress,
      amount: destinationAmount,
      token: cryptoToken,
      txHash: reference,
      bankDetails: {
        senderName: "Jumpa Naira account",
        senderBank: aellaAccount.bankName,
        senderAccountNumber: aellaAccount.accountNumber ?? undefined,
      },
      rampDetails: {
        provider: providerName,
        fiatCurrency: "NGN",
        fiatAmount,
        reference,
        ...(isCustom
          ? {
              fulfillmentAction: "CUSTOM_ONRAMP",
              targetToken: cryptoToken,
              expectedUsdc: String(txParams?.expectedUsdc || "0"),
              treasuryAddress: String(txParams?.treasuryAddress || ""),
              settlementStatus: "PENDING",
            }
          : {}),
      },
    },
    { audit: await captureRequestAuditContext({ req }) },
  ).catch((dbErr) =>
    console.warn(`[Chat] Aella onramp DB notice: ${formatOneLineError(dbErr)}`),
  );

  // 3. Debit user's Jumpa Naira account and send fiat to provider's collection account
  let payout: { reference: string; fee: number; totalDebited: number };
  try {
    payout = await withdrawAellaNgnFiat({
      userId,
      amount: fiatAmount,
      accountNumber: deposit.account_number,
      bankName: deposit.bank_name,
      bankCode: deposit.bank_code,
      accountName: deposit.account_name,
      narration: `Jumpa ${cryptoToken} conversion ${reference}`,
    });
  } catch (payoutErr: any) {
    if (payoutErr instanceof PayoutUnconfirmedError) {
      // Leave transaction PENDING — funds may still be in flight.
      return {
        ok: false,
        consumed: true,
        error: text.error.nairaSlow,
        status: 424,
      };
    }
    // Definite failure before/during Aella payout: mark the PENDING onramp record FAILED so it never orphans.
    if (reference) {
      await updateTransactionByReference(reference, {
        status: "FAILED",
      }).catch((dbErr) =>
        console.warn(
          `[Chat] Failed marking onramp ${reference} FAILED: ${formatOneLineError(dbErr)}`,
        ),
      );
    }
    if (isLimitError(payoutErr)) {
      return { ok: false, error: payoutErr.message, status: 400 };
    }
    return {
      ok: false,
      error:
        payoutErr instanceof Error && payoutErr.message.length < 140
          ? payoutErr.message
          : text.error.nairaPayoutFailed,
      status: 400,
    };
  }

  invalidateBalanceCache(userId);
  if (wallet.address) invalidateBalanceCache(wallet.address);
  updateWalletById(wallet._id, { lastUsedAt: new Date() }).catch(() => {});

  logUserActivity({
    userId,
    action: "ONRAMP_INITIATED",
    details: {
      reference,
      fiatAmount,
      fiatCurrency: "NGN",
      cryptoAmount: destinationAmount,
      cryptoToken,
      paidFromAella: true,
      aellaFee: payout.fee,
      totalDebited: payout.totalDebited,
    },
    req,
  }).catch(() => {});

  createNotification({
    userId,
    tab: "transactions",
    type: "ONRAMP_INITIATED",
    title: "Conversion Processing",
    body: `Paid ₦${payout.totalDebited.toLocaleString("en-NG")} from your Jumpa Naira account for ${destinationAmount} ${cryptoToken}.`,
    metadata: {
      reference,
      fiatAmount,
      cryptoAmount: destinationAmount,
      token: cryptoToken,
    },
    link: "/transactions",
  }).catch(() => {});

  const networkLabel = isCustom
    ? "Stellar"
    : rawChain.charAt(0).toUpperCase() + rawChain.slice(1);

  return {
    ok: true,
    txHash: reference,
    receiptCardData: {
      title: text.receipt.title.conversion,
      status: text.receipt.status.delivering,
      balance: {
        caption: text.receipt.caption.youReceive,
        value: destinationAmount,
        badge: cryptoToken,
      },
      stats: [
        { lead: text.receipt.lead.paidFrom, value: text.receipt.value.nairaAccount },
        { lead: text.receipt.lead.amount, value: `₦${fiatAmount.toLocaleString("en-NG")}` },
        { lead: text.receipt.lead.transferFee, value: `₦${payout.fee.toLocaleString("en-NG")}` },
        {
          lead: text.receipt.lead.totalDebited,
          value: `₦${payout.totalDebited.toLocaleString("en-NG")}`,
        },
        { lead: text.receipt.lead.network, value: networkLabel },
        {
          lead: text.receipt.lead.time,
          value: new Date().toLocaleTimeString("en-US", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "Africa/Lagos",
          }),
          at: new Date().toISOString(),
        },
      ],
    },
    assistantSummary: text.done.nairaConversion(
      `₦${payout.totalDebited.toLocaleString("en-NG")}`,
      destinationAmount,
      cryptoToken,
    ),
  };
}
