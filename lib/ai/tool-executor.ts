/**
 * Jumpa AI — Tool Executor
 *
 * Executes tool calls dispatched by the DeepSeek AI.
 * Each tool is network-scoped — the tool name is the source of truth for chain/network.
 * Returns both structured card data and a plain-text summary for the AI's follow-up response.
 */

import { getBridgeQuote } from "@/lib/bridge";
import { AGENT_CARDS_TEXT, type AgentCardsText } from "@/lib/i18n/agent-cards";
import { DEFAULT_LOCALE, LOCALE_CODES, type Locale } from "@/lib/i18n/locales";
import { normalizeAmount, parseAmountInput } from "@/lib/amount-input";
import { quoteEthereumDeliveryFeeUsdc } from "@/lib/chains/evm/ethereum-delivery-fee";
import {
  canReceiveStellarUsdc,
  fetchStellarBalances,
  fundTestnetAccount,
} from "@/lib/chains/stellar";
import { isTronAddress } from "@/lib/chains/tron/address";
import { getAssetLogo } from "@/lib/assets";
import type {
  AccountsCard,
  BridgeCard,
  ChatOption,
  PlansCard,
} from "@/lib/chat";
import { connectDB } from "@/lib/db";
import { getSwapQuote } from "@/lib/dex";
import type { SwapQuote } from "@/lib/dex/types";
import { findPaystackBank, validateAccountNumber } from "@/lib/paystack";
import {
  describeOfframpShortfall,
  getOfframpAllowance,
  type OfframpAllowance,
  offrampSenderAddress,
} from "@/lib/chains/offramp-transfer";
import {
  type CashOutPlan,
  cashOutCardFees,
  chatCashOutFeeNote,
  chatNairaCashOutFeeNote,
  nairaForTokens,
  type OfframpRates,
  offrampRates,
  planNairaCashOut,
  planTokenCashOut,
  tokensForNaira,
  UNLIMITED,
} from "@/lib/offramp-quote";
import { captureRequestAuditContext } from "@/lib/audit/request-context";
import {
  createTransactionRecord,
  describeCashOutsInFlight,
  findCashOutsAtLimit,
} from "@/lib/functions/transactionFunctions";
import { SwitchService } from "@/lib/switch";
import { resolveBankCode } from "@/lib/NigerianBanks";
import {
  getCachedWalletBalances,
  type TokenBalanceInfo,
} from "@/lib/wallet-balances";
import { Transaction } from "@/models/Transaction";
import { User } from "@/models/User";
import { Wallet } from "@/models/Wallet";
import { listSavingsPlansByUserId } from "@/lib/functions/savingsFunctions";
import {
  logUserActivity,
  getUserBeneficiaries,
  saveBeneficiary,
  updateBeneficiary,
  deleteBeneficiary,
  findSavedBeneficiaryByName,
} from "@/lib/functions/userFunctions";
import { buildFlowState, type ToolFlowState } from "./chat-flow";
import { toChatPlan } from "./savings-plan-card";
import { getNetworkFromToolName, type JumpaToolName } from "./tools";
import { analyzeImageWithGemini } from "./vision";
import { getCentiivQuote, createCentiivOnramp, createCentiivOfframp } from "@/lib/functions/centiivFunctions";
import { getOnrampNairaPerToken } from "@/lib/functions/onrampFunctions";
import {
  getCentiivBuyRate,
  getCentiivSellRate,
  getOfframpRates,
  getSwitchBuyRate,
  getSwitchSellRate,
  jumpaSwitchFeeAside,
  switchFeeNoteForAI,
} from "@/lib/functions/rampRateFunctions";
import {
  formatNaira,
  ONRAMP_MIN_USD,
  onrampMinMessage,
  onrampMinNaira,
} from "@/lib/naira-deposit";
import { findCentiivBank } from "@/lib/constants/centiiv-banks";
import { getLiveRates } from "@/lib/rates";
import { getSponsorKeypair } from "@/lib/chains/stellar/sponsor";
import { getTreasuryXlmForNewOrders } from "@/lib/chains/onramp-transfer-custom";
import { environment } from "@/lib/environment";
import { getActiveAellaNgnAccount } from "@/lib/functions/aellaFunctions";
import { calculateNgnWithdrawalFee } from "@/lib/ngn-account";

export type CardHint =
  | { type: "quote"; data: QuoteCardData }
  | { type: "bridge"; data: BridgeCard }
  | { type: "transfer"; data: Record<string, any> }
  | { type: "onramp"; data: Record<string, any> }
  | { type: "offramp"; data: Record<string, any> }
  | { type: "sep24"; data: Record<string, any> }
  | { type: "options"; data: { options: ChatOption[] } }
  | { type: "plans"; data: PlansCard }
  | { type: "accounts"; data: AccountsCard }
  | { type: "none" };

export interface QuoteCardData {
  title: string;
  status: { lead: string; value: string };
  pay: { caption: string; value: string; badge: string };
  receive: { caption: string; value: string; badge: string };
  stats: Array<{ lead?: string; value: string }>;
  _rawQuote: SwapQuote;
  network: "testnet" | "mainnet";
  chain: string;
}

export interface ToolResult {
  toolName: string;
  /** Plain-text summary sent back to the AI for its follow-up message */
  summaryForAI: string;
  /** Structured card data for the UI (if applicable) */
  cardHint: CardHint;
  /** Transaction params if this result requires a confirmation flow */
  transactionParams?: Record<string, any>;
  /** Accumulated multi-step flow state when returning a chooser card */
  flowState?: ToolFlowState;
  /** Whether this result needs user confirmation (PIN flow) */
  requiresConfirmation: boolean;
}

function mapAssetToTxChain(
  asset: string,
): "stellar" | "solana" | "base" | "eth" | "tron" {
  const c = (asset.split(":")[0] || "base").toLowerCase();
  if (c === "solana") return "solana";
  if (c === "stellar") return "stellar";
  if (c === "tron") return "tron";
  if (c === "ethereum" || c === "eth") return "eth";
  return "base";
}

/**
 * Execute a tool call from the AI and return a ToolResult.
 * @param toolName  - The function name the AI called
 * @param toolArgs  - The parsed arguments object
 * @param userCtx   - Runtime context (user addresses, authenticated userId, etc.)
 */
/** Assets Switch can pay out to NGN. */
const OFFRAMPABLE = new Set(["USDC", "USDT"]);

/**
 * Can this holding actually be cashed out? Stellar settles through Centiiv
 * rather than Switch, and Centiiv only handles USDC — so the chain decides the
 * token, not just the token itself.
 */
export function isSellable(token: TokenBalanceInfo): boolean {
  const symbol = token.symbol.toUpperCase();
  if (token.isTestnet || !OFFRAMPABLE.has(symbol)) return false;
  if (token.network?.toLowerCase().includes("stellar")) return symbol === "USDC";
  return true;
}

/**
 * Balances are printed rounded DOWN. A raw float ("7.9966835 XLM") reads as a
 * broken number, and rounding up would claim more than the wallet holds.
 */
function formatBalance(raw: string | number): string {
  const value = Number(raw);
  if (!Number.isFinite(value)) return "0";
  const digits = value > 0 && value < 0.01 ? 6 : 2;
  const factor = 10 ** digits;
  return (Math.floor(value * factor) / factor).toLocaleString("en-US", {
    maximumFractionDigits: digits,
  });
}

/**
 * Where the money comes from. The design draws a Savings/Balance split; there is
 * no savings balance yet, so the rows are the holdings that can actually be sold
 * — which is also what the offramp needs (token + network) and saves asking twice.
 */
function fundingOptions(
  tokens: TokenBalanceInfo[],
  t: AgentCardsText,
): ChatOption[] {
  return tokens
    .filter((token) => isSellable(token) && Number(token.balance) > 0)
    .map((token) => ({
      label: token.network
        ? t.common.tokenOn(token.symbol, token.network)
        : token.symbol,
      amount: formatBalance(token.balance),
      logo: getAssetLogo(token.symbol),
      reply: t.offramp.sell(token.symbol, token.network),
    }));
}

/**
 * Every pair that can be cashed out, as a chooser. Used only when balances
 * cannot be read — the user picks the network, we never assume one for them.
 */
const sellableAssets = (t: AgentCardsText): ChatOption[] =>
  [
    { symbol: "USDC", network: "Base" },
    { symbol: "USDC", network: "Solana" },
    { symbol: "USDC", network: "Ethereum" },
    { symbol: "USDC", network: "Stellar" },
    { symbol: "USDT", network: "Solana" },
    { symbol: "USDT", network: "Ethereum" },
  ].map(({ symbol, network }) => ({
    label: t.common.tokenOn(symbol, network),
    logo: getAssetLogo(symbol),
    reply: t.offramp.sell(symbol, network),
  }));

/** Map a balance record's network label to a Switch-supported chain identifier. */
function networkToSwitchChain(network?: string): string | null {
  if (!network) return null;
  const n = network.toLowerCase();
  // Stellar first — "Stellar Mainnet" would otherwise be read as Ethereum below.
  if (n.includes("stellar")) return "stellar";
  if (n.includes("base")) return "base";
  if (n.includes("solana")) return "solana";
  if (n.includes("tron")) return "tron";
  if (n.includes("ethereum") || (n.includes("mainnet") && !n.includes("stellar"))) return "ethereum";
  if (n.includes("polygon")) return "polygon";
  if (n.includes("arbitrum")) return "arbitrum";
  if (n.includes("optimism")) return "optimism";
  if (n.includes("avalanche")) return "avalanche";
  return null;
}

/** Banks that most often share a NUBAN, probed when only an account number is given. */
const CANDIDATE_BANKS = [
  "Aella MFB",
  "OPay",
  "Moniepoint",
  "PalmPay",
  "Kuda",
  "Guaranty Trust Bank",
  "Access Bank",
  "Zenith Bank",
  "First Bank of Nigeria",
  "United Bank For Africa",
];

/** Which of those actually hold the number — a NUBAN is not unique across banks. */
async function resolveBankCandidates(accountNumber: string) {
  let cleanNumber = accountNumber.trim().replace(/\D/g, "");
  if (cleanNumber.startsWith("234") && cleanNumber.length === 13) {
    cleanNumber = cleanNumber.slice(3);
  }
  const found = await Promise.all(
    CANDIDATE_BANKS.map(async (bankName) => {
      const bank = findPaystackBank(bankName);
      if (!bank) return null;
      try {
        const res = await validateAccountNumber(cleanNumber, bank.code);
        const holder = res?.data?.account_name?.trim();
        return res?.status && holder ? { bank: bank.name, holder } : null;
      } catch {
        return null;
      }
    }),
  );
  return found.filter((entry): entry is { bank: string; holder: string } =>
    Boolean(entry),
  );
}

/** The favorite/saved bank account or last account this user cashed out to, so the design's Saved Account row is real. */
async function lastPayoutAccount(userId: string) {
  await connectDB();
  // 1. Prioritize officially saved bank beneficiaries (isSaved: true, sorted by favorite and lastUsedAt)
  try {
    const savedBens = await getUserBeneficiaries(userId, "bank", true, 1);
    if (
      savedBens.length > 0 &&
      savedBens[0].details?.accountNumber &&
      savedBens[0].details?.bankName
    ) {
      return {
        bankName: savedBens[0].details.bankName,
        accountNumber: savedBens[0].details.accountNumber,
        accountName: savedBens[0].details.accountName || savedBens[0].name,
      };
    }
  } catch (err) {
    console.error("[ToolExecutor] Error fetching saved beneficiary for lastPayoutAccount:", err);
  }

  // 2. Fall back to previous successful transactions
  const previous = await Transaction.findOne({
    userId,
    "rampDetails.bankDetails.accountNumber": {
      $exists: true,
      $nin: [null, ""],
    },
  })
    .sort({ createdAt: -1 })
    .lean<{
      rampDetails?: {
        bankDetails?: {
          bankName?: string;
          accountNumber?: string;
          accountName?: string;
        };
      };
    }>();
  const saved = previous?.rampDetails?.bankDetails;
  return saved?.accountNumber && saved.bankName ? saved : null;
}

/** Savings goal categories. A Custom row opens a field in the card. Each sends its own label. */
const savingsCategories = (t: AgentCardsText): ChatOption[] => [
  { label: t.savings.categories.rent, icon: "savings" },
  { label: t.savings.categories.travel, icon: "savings" },
  { label: t.savings.categories.groceries, icon: "savings" },
  { label: t.savings.categories.transportation, icon: "savings" },
  {
    label: t.savings.categories.others,
    icon: "savings",
    custom: true,
    placeholder: t.savings.categoryPlaceholder,
  },
];

/** A category named in another language's chip, as its stored English name ("Loyer" → "Rent"). */
function storedCategory(text?: string): string | undefined {
  const wanted = text?.trim().toLowerCase();
  if (!wanted) return undefined;
  const english = AGENT_CARDS_TEXT[DEFAULT_LOCALE].savings.categories;
  const keys = Object.keys(english) as (keyof typeof english)[];
  const key = keys.find((k) =>
    LOCALE_CODES.some(
      (code) =>
        code !== DEFAULT_LOCALE &&
        AGENT_CARDS_TEXT[code].savings.categories[k].toLowerCase() === wanted,
    ),
  );
  return key ? english[key] : undefined;
}

/** The savings choosers the design draws. A Custom row opens a field in the card. */
const savingsAmounts = (t: AgentCardsText): ChatOption[] => [
  { label: "$1000" },
  { label: "$10,000" },
  { label: "$25,000" },
  { label: "$100,000" },
  {
    label: t.common.customAmount,
    custom: true,
    placeholder: t.savings.amountPlaceholder,
  },
];

const savingsDurations = (t: AgentCardsText): ChatOption[] => [
  { label: t.savings.days(30) },
  { label: t.savings.days(60) },
  { label: t.savings.days(90) },
  {
    label: t.savings.customDuration,
    custom: true,
    placeholder: t.savings.durationPlaceholder,
  },
];

const savingsInitialDeposits = (t: AgentCardsText): ChatOption[] => [
  { label: t.savings.skipDeposit, reply: "$0" },
  { label: "$10", reply: "$10" },
  { label: "$25", reply: "$25" },
  { label: "$50", reply: "$50" },
  {
    label: t.common.customAmount,
    custom: true,
    placeholder: t.savings.usdPlaceholder,
  },
];

const savingsDepositQuickAmounts = (t: AgentCardsText): ChatOption[] => [
  { label: "$25", reply: "$25" },
  { label: "$50", reply: "$50" },
  { label: "$100", reply: "$100" },
  { label: "$250", reply: "$250" },
  {
    label: t.common.customAmount,
    custom: true,
    placeholder: t.savings.usdPlaceholder,
  },
];

/** The two networks a Stellar swap can run on. */
const swapNetworks = (t: AgentCardsText): ChatOption[] => [
  {
    label: "Stellar Testnet",
    description: t.swap.testnetDescription,
    icon: "crypto",
    reply: t.swap.onNetwork("Stellar Testnet"),
  },
  {
    label: "Stellar Mainnet",
    description: t.swap.mainnetDescription,
    icon: "crypto",
    reply: t.swap.onNetwork("Stellar Mainnet"),
  },
];

/** Soroswap trades XLM against USDC; there is no third asset to offer. */
const SWAP_ASSETS = ["XLM", "USDC"] as const;

const swapFromOptions = (t: AgentCardsText): ChatOption[] =>
  SWAP_ASSETS.map((token) => ({
    label: token,
    logo: getAssetLogo(token),
    reply: t.swap.from(token),
  }));

const swapToOptions = (from: string, t: AgentCardsText): ChatOption[] =>
  SWAP_ASSETS.filter((token) => token !== from).map((token) => ({
    label: token,
    logo: getAssetLogo(token),
    reply: t.swap.receive(token),
  }));

const swapAmountOptions = (token: string, t: AgentCardsText): ChatOption[] => [
  { label: `10 ${token}` },
  { label: `25 ${token}` },
  { label: `50 ${token}` },
  { label: `100 ${token}` },
  {
    label: t.common.customAmount,
    custom: true,
    placeholder: t.swap.amountIn(token),
  },
];

/** Supported chains for cross-chain USDC bridging via Circle CCTP v2. */
async function getBridgeSourceChainOptions(
  text: AgentCardsText,
  userId?: string,
  stellarAddress?: string,
  toChain?: "stellar" | "base" | "ethereum" | null,
): Promise<ChatOption[]> {
  let stellarUsdc = "0.00";
  let baseUsdc = "0.00";
  let ethUsdc = "0.00";

  try {
    if (userId && userId !== "UNKNOWN") {
      const balances = await getCachedWalletBalances(userId);
      if (balances?.tokens) {
        for (const t of balances.tokens) {
          if (t.symbol?.toUpperCase() === "USDC") {
            const net = (t.network || "").toLowerCase();
            if (net.includes("stellar") && !t.isTestnet) {
              stellarUsdc = formatBalance(t.balance);
            } else if (net.includes("base") && !t.isTestnet) {
              baseUsdc = formatBalance(t.balance);
            } else if (net.includes("eth") && !t.isTestnet) {
              ethUsdc = formatBalance(t.balance);
            }
          }
        }
      }
    }

    if (
      stellarAddress &&
      stellarAddress.startsWith("G") &&
      stellarUsdc === "0.00"
    ) {
      const stellar = await fetchStellarBalances(stellarAddress);
      if (stellar.mainnet?.usdc) {
        stellarUsdc = formatBalance(stellar.mainnet.usdc);
      }
    }
  } catch (err) {
    console.warn(
      "[Bridge] Error loading mainnet balances for chain options:",
      err,
    );
  }

  const all: {
    id: "stellar" | "base" | "ethereum";
    label: string;
    description: string;
    amount: string;
    logo: string;
    reply: string;
  }[] = [
      {
        id: "stellar",
        label: "Stellar",
        description: "Circle CCTP v2",
        amount: `${stellarUsdc} USDC`,
        logo: "/coins/xlm.webp",
        reply: text.bridge.from("Stellar"),
      },
      {
        id: "base",
        label: "Base",
        description: "Circle CCTP v2",
        amount: `${baseUsdc} USDC`,
        logo: "/coins/base.webp",
        reply: text.bridge.from("Base"),
      },
      {
        id: "ethereum",
        label: "Ethereum",
        description: "Circle CCTP v2",
        amount: `${ethUsdc} USDC`,
        logo: "/coins/eth.webp",
        reply: text.bridge.from("Ethereum"),
      },
    ];

  return all
    .filter((c) => !toChain || c.id !== toChain)
    .map((c) => ({
      label: c.label,
      description: c.description,
      amount: c.amount,
      logo: c.logo,
      reply: c.reply,
    }));
}

function bridgeDestChains(
  fromChain: "stellar" | "base" | "ethereum",
  t: AgentCardsText,
): ChatOption[] {
  const all: {
    id: "stellar" | "base" | "ethereum";
    label: string;
    description: string;
    logo: string;
    reply: string;
  }[] = [
      {
        id: "stellar",
        label: "Stellar",
        description: "Circle CCTP v2",
        logo: "/coins/xlm.webp",
        reply: t.bridge.to("Stellar"),
      },
      {
        id: "base",
        label: "Base",
        description: "Circle CCTP v2",
        logo: "/coins/base.webp",
        reply: t.bridge.to("Base"),
      },
      {
        id: "ethereum",
        label: "Ethereum",
        description: "Circle CCTP v2",
        logo: "/coins/eth.webp",
        reply: t.bridge.to("Ethereum"),
      },
    ];
  return all
    .filter((c) => c.id !== fromChain)
    .map((c) => ({
      label: c.label,
      description: c.description,
      logo: c.logo,
      reply: c.reply,
    }));
}

const bridgeAmounts = (t: AgentCardsText): ChatOption[] => [
  { label: "1 USDC", amount: "$1.00", logo: "/coins/usdc.webp", reply: "1 USDC" },
  { label: "5 USDC", amount: "$5.00", logo: "/coins/usdc.webp", reply: "5 USDC" },
  { label: "10 USDC", amount: "$10.00", logo: "/coins/usdc.webp", reply: "10 USDC" },
  { label: "25 USDC", amount: "$25.00", logo: "/coins/usdc.webp", reply: "25 USDC" },
  {
    label: t.common.customAmount,
    custom: true,
    placeholder: t.bridge.amountPlaceholder,
  },
];

/** Offered when an on-ramp is under the minimum: the minimum, two round sums, or their own. */
function onrampAmountOptions(
  asset: string,
  token: string,
  nairaPerToken: number,
  t: AgentCardsText,
): ChatOption[] {
  const chain = asset.split(":")[0] ?? "";
  const where = t.common.tokenOn(
    token,
    `${chain.charAt(0).toUpperCase()}${chain.slice(1)}`,
  );
  const row = (usd: number): ChatOption => {
    const naira = Math.ceil(usd * nairaPerToken);
    return {
      label: formatNaira(naira),
      amount: `$${usd.toFixed(2)}`,
      logo: getAssetLogo(token),
      reply: t.onramp.depositFor(naira.toLocaleString("en-NG"), where),
    };
  };
  const min = onrampMinNaira(nairaPerToken);
  return [
    row(ONRAMP_MIN_USD),
    row(5),
    row(10),
    {
      label: t.common.customAmount,
      custom: true,
      placeholder: t.onramp.minPlaceholder(min.toLocaleString("en-NG")),
    },
  ];
}

/** Where to send a deposit instead when their Stellar wallet can't take USDC yet. */
function stellarOnrampFallbacks(
  fiatAmount: number,
  t: AgentCardsText,
): ChatOption[] {
  const naira = fiatAmount.toLocaleString("en-NG");
  const onBase = t.common.tokenOn("USDC", "Base");
  const onSolana = t.common.tokenOn("USDC", "Solana");
  return [
    { label: onBase, logo: getAssetLogo("base"), reply: t.onramp.depositFor(naira, onBase) },
    { label: onSolana, logo: getAssetLogo("sol"), reply: t.onramp.depositFor(naira, onSolana) },
  ];
}

/** A provider's ISO deadline as a Lagos clock time, e.g. "3:45 PM"; null when it sent none. */
function lagosTime(iso?: string): string | null {
  const at = iso ? new Date(iso) : null;
  if (!at || Number.isNaN(at.getTime())) return null;
  return at.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Africa/Lagos",
  });
}

function parseBridgeChain(
  val?: string,
): "stellar" | "base" | "ethereum" | null {
  if (!val) return null;
  const s = val.toLowerCase().trim();
  if (s.includes("stellar") || s.includes("xlm") || s.includes("soroban"))
    return "stellar";
  if (s.includes("base")) return "base";
  if (s.includes("eth") || s.includes("sepolia") || s.includes("ethereum"))
    return "ethereum";
  return null;
}

function getBridgeChainDisplayName(
  chain: "stellar" | "base" | "ethereum",
): string {
  switch (chain) {
    case "stellar":
      return "Stellar";
    case "base":
      return "Base";
    case "ethereum":
      return "Ethereum";
  }
}

/**
 * Loads the user's actual wallet balance for proposal cards.
 * Returns formatted string like "$150.00" or specific token balance if available.
 */
async function getActualUserBalance(
  userId?: string,
  stellarAddress?: string,
  tokenSymbol: string = "USDC",
): Promise<string> {
  try {
    if (!userId && !stellarAddress) return "$0.00";

    const target = userId || stellarAddress!;
    const balances = await getCachedWalletBalances(target);

    if (balances) {
      // 1. Check for specific token in the user's balance
      const token =
        balances.tokens?.find(
          (t) =>
            t.symbol.toUpperCase() === tokenSymbol.toUpperCase() &&
            Number(t.balance) > 0,
        ) ||
        balances.tokens?.find(
          (t) => t.symbol.toUpperCase() === tokenSymbol.toUpperCase(),
        );

      if (token && Number(token.balance) > 0) {
        return `$${Number(token.balance).toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`;
      }

      // 2. If token balance is 0 or not found, fall back to totalUsd (matching balance-sheet.tsx)
      if (balances.totalUsd && Number(balances.totalUsd) > 0) {
        return `$${Number(balances.totalUsd).toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`;
      }
    }

    // 3. Fallback directly to Stellar Horizon if stellarAddress is available
    if (stellarAddress && stellarAddress.startsWith("G")) {
      const stellar = await fetchStellarBalances(stellarAddress);
      const testnetUsdc = Number(stellar.testnet?.usdc || 0);
      const mainnetUsdc = Number(stellar.mainnet?.usdc || 0);
      const totalUsdc = testnetUsdc > 0 ? testnetUsdc : mainnetUsdc;
      if (totalUsdc > 0) {
        return `$${totalUsdc.toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`;
      }
    }

    return "$0.00";
  } catch (err) {
    console.warn("[ToolExecutor] Error fetching actual user balance:", err);
    return "$0.00";
  }
}

export async function executeTool(
  toolName: string,
  toolArgs: Record<string, any>,
  userCtx: {
    stellarAddress: string;
    userId?: string;
    /** Language for the text on the cards this builds. */
    locale?: Locale;
  },
): Promise<ToolResult> {
  const name = toolName as JumpaToolName;
  const userId = userCtx.userId || "UNKNOWN";
  const locale = userCtx.locale ?? DEFAULT_LOCALE;
  const t = AGENT_CARDS_TEXT[locale];

  switch (name) {
    case "analyze_image": {
      const { imageUrl, question } = toolArgs as {
        imageUrl: string;
        question?: string;
      };

      if (!imageUrl) {
        return {
          toolName: name,
          summaryForAI: "No image URL provided to analyze.",
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      const result = await analyzeImageWithGemini(imageUrl, question);
      return {
        toolName: name,
        summaryForAI: result.analysis,
        cardHint: { type: "none" },
        requiresConfirmation: false,
      };
    }

    // ── Stellar Testnet Swap Quote
    // ── Cross-chain Bridge Quote (Circle CCTP v2) — multi-step interactive flow
    case "bridge_tokens": {
      const { fromToken, toToken, amount, fromChain, toChain } = toolArgs as {
        fromToken?: string;
        toToken?: string;
        amount?: string;
        fromChain?: string;
        toChain?: string;
      };

      const parsedFromChain = parseBridgeChain(fromChain);
      const parsedToChain = parseBridgeChain(toChain);

      const normalizedAmount = normalizeAmount(amount);
      const cleanAmount =
        normalizedAmount !== null && Number(normalizedAmount) > 0
          ? normalizedAmount
          : null;

      // Step 1: Source chain picker
      if (!parsedFromChain) {
        const options = await getBridgeSourceChainOptions(
          t,
          userId,
          userCtx.stellarAddress,
          parsedToChain,
        );

        return {
          toolName: name,
          summaryForAI: "Select the network you want to bridge from.",
          cardHint: {
            type: "options",
            data: { options },
          },
          requiresConfirmation: false,
        };
      }

      // Step 2: Destination chain picker
      if (!parsedToChain || parsedToChain === parsedFromChain) {
        const fromDisplayName = getBridgeChainDisplayName(parsedFromChain);
        return {
          toolName: name,
          summaryForAI: `Bridging from **${fromDisplayName}** — select the network to receive the funds.`,
          cardHint: {
            type: "options",
            data: { options: bridgeDestChains(parsedFromChain, t) },
          },
          requiresConfirmation: false,
        };
      }

      const fromDisplayName = getBridgeChainDisplayName(parsedFromChain);
      const toDisplayName = getBridgeChainDisplayName(parsedToChain);

      // Step 3: Amount picker (prelisted options + custom amount option)
      if (!cleanAmount) {
        return {
          toolName: name,
          summaryForAI: `Select or enter the amount of **USDC** to bridge from **${fromDisplayName}** to **${toDisplayName}**.`,
          cardHint: {
            type: "options",
            data: { options: bridgeAmounts(t) },
          },
          requiresConfirmation: false,
        };
      }

      // Step 4: All required parameters provided. Connect wallet and generate quote proposal.
      await connectDB();
      let wallet = null;
      if (userId && userId !== "UNKNOWN") {
        wallet = await Wallet.findOne({ userId });
      }
      const stellarAddr =
        wallet?.addresses?.xlm || userCtx.stellarAddress || "";
      const evmAddr =
        wallet?.addresses?.base || wallet?.addresses?.eth || "";

      const ethereumDeliveryFeeUsdc =
        parsedToChain === "ethereum" ? await quoteEthereumDeliveryFeeUsdc() : 0;

      let quote: ReturnType<typeof getBridgeQuote>;
      try {
        quote = getBridgeQuote({
          fromToken: "USDC",
          toToken: "USDC",
          amount: cleanAmount,
          fromChain: parsedFromChain,
          toChain: parsedToChain,
          ethereumDeliveryFeeUsdc,
        });
      } catch (err: any) {
        return {
          toolName: name,
          summaryForAI:
            err?.message || "That bridge route is not available right now.",
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      const recipientAddress =
        quote.toChain === "stellar" ? stellarAddr : evmAddr;

      const cardData: BridgeCard = {
        title: t.bridge.title,
        status: { lead: t.bridge.arrival, value: quote.estimatedTime || "~20s" },
        pay: {
          caption: t.common.youPay,
          value: quote.amountIn,
          badge: quote.fromToken,
          chain: quote.fromChain,
        },
        receive: {
          caption: t.common.youReceive,
          value: quote.amountOut,
          badge: quote.toToken,
          chain: quote.toChain,
        },
        stats: [
          { lead: t.bridge.rate, value: quote.rate },
          { lead: t.bridge.fee, value: quote.fee === "0.00" ? "0.00 USDC" : quote.fee },
        ],
      };

      return {
        toolName: name,
        summaryForAI:
          "The bridge quote card is displayed on the screen. Ask the user to review the details and confirm if they would like to proceed. Do NOT re-list the amounts, rates, or fees in your response.",
        cardHint: { type: "bridge", data: cardData },
        transactionParams: {
          type: "bridge",
          fromToken: quote.fromToken,
          toToken: quote.toToken,
          fromAmount: quote.amountIn,
          toAmount: quote.amountOut,
          fromChain: quote.fromChain,
          toChain: quote.toChain,
          currency: quote.fromToken,
          fee: quote.fee,
          provider: quote.provider || "Circle CCTP v2",
          recipientAddress,
          transferType: "fast",
        },
        requiresConfirmation: true,
      };
    }

    // Walks the user through network, pair and amount, one card per answer,
    // then hands over to the quote tool for the network they picked.
    case "swap_tokens": {
      const { network, fromToken, toToken, amount } = toolArgs as {
        network?: string;
        fromToken?: string;
        toToken?: string;
        amount?: string;
      };

      const chosen = network?.toLowerCase().trim();
      if (chosen !== "testnet" && chosen !== "mainnet") {
        return {
          toolName: name,
          summaryForAI: "Which network should the swap run on?",
          cardHint: { type: "options", data: { options: swapNetworks(t) } },
          requiresConfirmation: false,
        };
      }

      const asset = (value?: string) => {
        const upper = value?.toUpperCase().trim();
        return SWAP_ASSETS.find((token) => token === upper);
      };

      const from = asset(fromToken);
      if (!from) {
        return {
          toolName: name,
          summaryForAI: "Which token are they swapping from?",
          cardHint: { type: "options", data: { options: swapFromOptions(t) } },
          requiresConfirmation: false,
        };
      }

      const to = asset(toToken);
      if (!to || to === from) {
        return {
          toolName: name,
          summaryForAI: `Swapping **${from}** — which token should they receive?`,
          cardHint: {
            type: "options",
            data: { options: swapToOptions(from, t) },
          },
          requiresConfirmation: false,
        };
      }

      const size = parseAmountInput(amount) ?? Number.NaN;
      if (!Number.isFinite(size) || size <= 0) {
        return {
          toolName: name,
          summaryForAI: `How much **${from}** should be swapped for **${to}**?`,
          cardHint: {
            type: "options",
            data: { options: swapAmountOptions(from, t) },
          },
          requiresConfirmation: false,
        };
      }

      // Pre-check user balance on Stellar
      if (userCtx.stellarAddress && userCtx.stellarAddress.startsWith("G")) {
        try {
          const stellar = await fetchStellarBalances(userCtx.stellarAddress);
          const netBals = chosen === "testnet" ? stellar.testnet : stellar.mainnet;
          const availStr =
            from === "XLM" ? netBals?.native : (netBals as any)?.[from.toLowerCase()];
          if (availStr !== undefined) {
            const avail = Number.parseFloat(availStr);
            if (Number.isFinite(avail) && size > avail) {
              const formattedAvail = avail.toFixed(2);
              return {
                toolName: name,
                summaryForAI: `Insufficient ${from} balance: The user has ${formattedAvail} ${from} on Stellar ${chosen}, but asked to swap ${size} ${from}. Inform the user they only have ${formattedAvail} ${from} and ask if they want to swap ${formattedAvail} ${from} or a smaller amount.`,
                cardHint: {
                  type: "options",
                  data: {
                    options:
                      avail > 0
                        ? [
                          {
                            label: t.swap.all(formattedAvail, from),
                            reply: t.swap.amountReply(formattedAvail, from, to, chosen),
                          },
                          {
                            label: t.swap.half((avail / 2).toFixed(2), from),
                            reply: t.swap.amountReply((avail / 2).toFixed(2), from, to, chosen),
                          },
                        ]
                        : [],
                  },
                },
                requiresConfirmation: false,
              };
            }
          }
        } catch (err) {
          console.warn("[swap_tokens] Balance pre-check error:", err);
        }
      }

      return {
        toolName: name,
        summaryForAI:
          `Every detail is known: ${size} ${from} to ${to} on Stellar ${chosen}. ` +
          `Now call stellar_${chosen}_swap_quote with fromToken "${from}", ` +
          `toToken "${to}" and fromAmount "${size}". Say nothing to the user first.`,
        cardHint: { type: "none" },
        requiresConfirmation: false,
      };
    }

    case "stellar_testnet_swap_quote":
    case "stellar_mainnet_swap_quote": {
      const network = getNetworkFromToolName(name);
      const { fromToken, toToken, fromAmount } = toolArgs as {
        fromToken: string;
        toToken: string;
        fromAmount: string;
      };

      // Pre-check balance before creating quote card
      if (userCtx.stellarAddress && userCtx.stellarAddress.startsWith("G")) {
        try {
          const stellar = await fetchStellarBalances(userCtx.stellarAddress);
          const netBals = network === "testnet" ? stellar.testnet : stellar.mainnet;
          const tokenKey =
            fromToken.toUpperCase() === "XLM" ? "native" : fromToken.toLowerCase();
          const availStr = (netBals as any)?.[tokenKey];
          if (availStr !== undefined) {
            const avail = Number.parseFloat(availStr);
            const needed = Number.parseFloat(fromAmount);
            if (Number.isFinite(avail) && Number.isFinite(needed) && needed > avail) {
              const formattedAvail = avail.toFixed(2);
              return {
                toolName: name,
                summaryForAI: `Insufficient ${fromToken} balance: The user has ${formattedAvail} ${fromToken} on Stellar ${network}, but requested to swap ${fromAmount} ${fromToken}. Inform the user they only have ${formattedAvail} ${fromToken} and ask if they'd like to swap an amount up to ${formattedAvail} ${fromToken} instead. Do not display a quote card.`,
                cardHint: {
                  type: "options",
                  data: {
                    options:
                      avail > 0
                        ? [
                          {
                            label: t.swap.all(formattedAvail, fromToken),
                            reply: t.swap.amountReply(formattedAvail, fromToken, toToken, network),
                          },
                          {
                            label: t.swap.half((avail / 2).toFixed(2), fromToken),
                            reply: t.swap.amountReply((avail / 2).toFixed(2), fromToken, toToken, network),
                          },
                        ]
                        : [],
                  },
                },
                requiresConfirmation: false,
              };
            }
          }
        } catch (balErr) {
          console.warn("[swap_quote] Balance pre-check error:", balErr);
        }
      }

      let quote: SwapQuote;
      try {
        quote = await getSwapQuote({
          chain: "stellar",
          assetIn: fromToken,
          assetOut: toToken,
          amount: fromAmount,
          slippageTolerance: 0.5,
          network,
        });
      } catch (err: any) {
        const msg =
          err?.message?.includes("liquidity") ||
            err?.message?.includes("few_offers")
            ? `There isn't enough liquidity in the Stellar ${network} orderbook for **${fromAmount} ${fromToken} → ${toToken}**. Try a smaller amount like **5–10 ${fromToken}**.`
            : `Failed to fetch a swap quote on Stellar ${network}: ${err?.message || "Unknown error"}. The pair may not be tradeable right now.`;
        return {
          toolName: name,
          summaryForAI: msg,
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      const cardData: QuoteCardData = {
        title: t.swap.title,
        status: { lead: "", value: "" },
        pay: { caption: t.common.youPay, value: quote.amountIn, badge: fromToken },
        receive: {
          caption: t.common.youReceive,
          value: quote.amountOut,
          badge: toToken,
        },
        // Leads stay English: QuoteCard finds these stats by "Rate" / "Fee".
        stats: [
          { lead: "Rate ", value: quote.rate },
          { lead: "Est. Fee ", value: quote.estimatedFee },
        ],
        _rawQuote: quote,
        network,
        chain: "stellar",
      };

      return {
        toolName: name,
        summaryForAI:
          "The swap quote card has been shown to the user. Direct the user to review the quote and confirm to proceed. Do NOT re-list the amounts, rates, slippage, or fees in your response.",
        cardHint: { type: "quote", data: cardData },
        transactionParams: {
          type: "swap",
          fromToken,
          toToken,
          fromAmount: quote.amountIn,
          toAmount: quote.amountOut,
          chain: "stellar",
          network,
          currency: fromToken,
          protocol: quote.protocol,
        },
        requiresConfirmation: true,
      };
    }

    // ── Stellar Balance
    case "stellar_testnet_balance":
    case "stellar_mainnet_balance": {
      const network = getNetworkFromToolName(name);
      const providedAddress = String(toolArgs.address || "").trim();
      const targetAddress =
        providedAddress.startsWith("G") && providedAddress.length === 56
          ? providedAddress
          : userCtx.stellarAddress;

      if (!targetAddress || !targetAddress.startsWith("G")) {
        return {
          toolName: name,
          summaryForAI: "Invalid Stellar public key.",
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      let balances: { native: string; usdc: string; usdt: string };
      try {
        const result = await fetchStellarBalances(targetAddress);
        balances = network === "testnet" ? result.testnet : result.mainnet;
      } catch {
        return {
          toolName: name,
          summaryForAI: `Failed to fetch Stellar ${network} balance for ${targetAddress}. The account may not be activated yet.`,
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      return {
        toolName: name,
        summaryForAI: [
          `Stellar ${network} balances for ${targetAddress}:`,
          `- XLM: ${balances.native} XLM`,
          `- USDC: ${balances.usdc} USDC`,
        ].join("\n"),
        cardHint: { type: "none" },
        requiresConfirmation: false,
      };
    }

    // ── Portfolio
    case "check_portfolio": {
      const aellaAcct = await getActiveAellaNgnAccount(userId).catch(
        () => null,
      );
      const nairaLine = aellaAcct
        ? ` Also include their **Jumpa Naira account** balance: **₦${aellaAcct.balance.toLocaleString("en-NG")}**` +
          (aellaAcct.accountNumber
            ? ` (Account: ${aellaAcct.accountNumber}, ${aellaAcct.bankName}).`
            : ".")
        : " They do not have an active Jumpa Naira account yet.";

      return {
        toolName: name,
        summaryForAI:
          "Portfolio crypto balances are available in the user context. List them clearly AND always include their Jumpa Naira account balance." +
          nairaLine,
        cardHint: { type: "none" },
        requiresConfirmation: false,
      };
    }

    // ── Jumpa Naira Account Details & Balance
    case "get_naira_account": {
      const { balanceOnly = false } = toolArgs as { balanceOnly?: boolean };
      const aellaAcct = await getActiveAellaNgnAccount(userId).catch(
        () => null,
      );
      if (!aellaAcct || !aellaAcct.accountNumber) {
        return {
          toolName: name,
          summaryForAI:
            "The user does not have an active **Jumpa Naira account** yet. Tell them plainly they can activate it from the **Naira Account** screen in the app.",
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      const balText = `₦${aellaAcct.balance.toLocaleString("en-NG")}`;

      if (balanceOnly) {
        return {
          toolName: name,
          summaryForAI: `The user's **Jumpa Naira** balance is **${balText}**. Reply with ONLY the Naira balance figure in 1 short sentence — do NOT list bank name, account name, or account number.`,
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      return {
        toolName: name,
        summaryForAI: "",
        cardHint: {
          type: "accounts",
          data: {
            title: t.nairaAccount.title,
            account: {
              lines: [
                {
                  label: t.common.accountName,
                  value: aellaAcct.accountName || "",
                },
                { label: t.common.bankName, value: aellaAcct.bankName },
                { label: t.nairaAccount.balance, value: balText },
              ],
              field: {
                caption: t.common.accountNumber,
                value: aellaAcct.accountNumber,
              },
              action: { label: t.common.copy, kind: "copy" },
            },
          },
        },
        requiresConfirmation: false,
      };
    }

    // ── Send Funds
    case "send_funds": {
      // Canonical digits, so the card shows exactly the amount the transfer will move.
      const amount = normalizeAmount(toolArgs.amount) ?? "0";
      const token = String(toolArgs.token || "XLM").toUpperCase();
      const chain = String(toolArgs.chain || "stellar").toLowerCase();
      const network = (toolArgs.network || "testnet") as "testnet" | "mainnet";

      let recipient = String(toolArgs.recipient || "").trim();
      if (
        !recipient ||
        recipient.toLowerCase().includes("my wallet") ||
        recipient.toLowerCase().includes("myself")
      ) {
        recipient = userCtx.stellarAddress;
      }

      let savedRecipientName: string | undefined;
      if (userId && userId !== "UNKNOWN" && recipient && !recipient.startsWith("G")) {
        try {
          const found = await findSavedBeneficiaryByName(userId, recipient, "wallet");
          if (found) {
            savedRecipientName = found.name;
            recipient = found.details?.walletAddress || found.identifier;
            if (recipient.includes(":")) {
              recipient = recipient.split(":")[1];
            }
          }
        } catch (err) {
          console.error("[ToolExecutor] Error finding saved wallet beneficiary:", err);
        }
      }

      // If it's a Stellar address (starting with G or g and length 56), ensure uppercase
      if ((recipient.startsWith("G") || recipient.startsWith("g")) && recipient.length === 56) {
        recipient = recipient.toUpperCase();
      }

      // Guard: send_funds is strictly for on-chain wallet addresses (Stellar, EVM, Tron, Solana).
      // Never emit a broken transfer card for bank names (e.g. "OPay", "Kuda") or 10-digit NUBANs.
      const isStellarAddr = /^G[A-Z2-7]{55}$/.test(recipient);
      const isEvmAddr = /^0x[a-fA-F0-9]{40}$/.test(recipient);
      const isTronAddr = isTronAddress(recipient);
      const isSolanaAddr =
        !isStellarAddr &&
        !isEvmAddr &&
        !isTronAddr &&
        /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(recipient);

      if (!isStellarAddr && !isEvmAddr && !isTronAddr && !isSolanaAddr) {
        const looksLikeBank =
          /^\d{10}$/.test(recipient) ||
          Boolean(findPaystackBank(recipient)) ||
          /\b(opay|palmpay|kuda|moniepoint|gtb|gtbank|zenith|access|uba|first\s*bank|wema|fcmb|fidelity|sterling|polaris|union\s*bank|providus|vfd|bank)\b/i.test(
            recipient,
          );

        return {
          toolName: name,
          summaryForAI: looksLikeBank
            ? `"${recipient}" is a bank or Naira bank account, NOT a crypto wallet address. Do NOT use send_funds for bank payouts. Use the crypto-to-bank offramp / cash-out tool instead (check the user's saved bank beneficiaries first, or ask for their 10-digit account number if not saved).`
            : `"${recipient}" is not a valid Stellar ('G...'), EVM ('0x...'), Tron ('T...'), or Solana wallet address, and no saved wallet beneficiary matched. Ask the user for a valid wallet address, or use the offramp tool if they want to cash out to a Nigerian bank account.`,
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      console.log(`[ToolExecutor] [User: ${userId}] send_funds draft:`, {
        amount,
        token,
        recipient,
        savedRecipientName,
        chain,
        network,
      });

      const actualBalance = await getActualUserBalance(
        userCtx.userId,
        userCtx.stellarAddress,
        token,
      );

      const resolvedChain = isTronAddr
        ? "tron"
        : isEvmAddr
          ? chain === "ethereum" || chain === "eth" || token === "USDT"
            ? "ethereum"
            : "base"
          : isSolanaAddr
            ? "solana"
            : chain;

      const cardData = {
        title: t.transfer.title,
        contact: {
          name:
            savedRecipientName ||
            (recipient.length > 20
              ? `${recipient.slice(0, 8)}...${recipient.slice(-6)}`
              : recipient),
          handle:
            isStellarAddr || isEvmAddr || isTronAddr || isSolanaAddr
              ? `${recipient.slice(0, 6)}...${recipient.slice(-6)}`
              : recipient.startsWith("@")
                ? recipient
                : `@${recipient}`,
          avatar:
            "https://res.cloudinary.com/dyedbeksr/image/upload/v1763964534/Group_1000003624_nrunnu.png",
        },
        amount: { caption: t.transfer.youllSend, value: `${amount} ${token}` },
        prompt: t.transfer.prompt,
        options: [{ symbol: token, balance: actualBalance, amount, selected: true }],
      };

      return {
        toolName: name,
        summaryForAI: `Transfer card shown for sending ${amount} ${token} to ${recipient} on ${resolvedChain} ${network}. Tell the user to confirm to proceed. Do NOT use emojis or instruct them to click buttons or enter PINs.`,
        cardHint: { type: "transfer", data: cardData },
        transactionParams: {
          type: "transfer",
          amount,
          token,
          chain: resolvedChain,
          network,
          recipient,
        },
        requiresConfirmation: true,
      };
    }

    // ── SEP-24 Hosted Anchor (Live SEP-10 + SEP-24)
    case "stellar_sep24_sandbox": {
      const {
        assetCode = "ARS",
        type = "deposit",
        amount: rawAmount = "20",
        anchorName = "Anclap (Mainnet)",
      } = toolArgs as {
        assetCode?: string;
        type?: "deposit" | "withdraw";
        amount?: string;
        anchorName?: string;
      };

      const amount = normalizeAmount(rawAmount) ?? "20";
      let stellarAddress = userCtx?.stellarAddress;
      let userName = "Jumpa User";
      let userEmail = "";

      if (userId) {
        const [wallet, user] = await Promise.all([
          Wallet.findOne({ userId }),
          User.findOne({ $or: [{ _id: userId }, { id: userId }] }),
        ]);

        if (!stellarAddress && wallet) {
          stellarAddress = wallet.addresses?.xlm || wallet.address;
        }
        if (user) {
          if (user.name) userName = user.name;
          if (user.email) userEmail = user.email;
        }
      }

      const lowerAnchor = anchorName.toLowerCase();
      const anchorId = lowerAnchor.includes("testanchor")
        ? "testanchor"
        : lowerAnchor.includes("moneygram")
          ? "moneygram"
          : "anclap";

      const cardData = {
        anchorId,
        anchorName,
        assetCode,
        account: stellarAddress || "",
        userName,
        userEmail,
        type,
        amount,
      };

      return {
        toolName: "stellar_sep24_sandbox",
        summaryForAI:
          `Prepared live SEP-24 ${type} card for ${amount} ${assetCode} via ${anchorName} for Stellar account ${stellarAddress || "user wallet"}. ` +
          `The user can launch the SEP-24 sheet, confirm with their PIN to complete SEP-10 authentication, and proceed inside the anchor's hosted portal.`,
        cardHint: {
          type: "sep24",
          data: cardData,
        },
        requiresConfirmation: false,
      };
    }

    // ── Onramp NGN — powered by Switch
    case "onramp_ngn": {
      const {
        fiatAmount,
        cryptoAmount,
        cryptoToken,
        asset,
        walletAddress,
        paymentSource,
      } = toolArgs as {
        fiatAmount?: string;
        cryptoAmount?: string;
        cryptoToken: string;
        asset: string;
        walletAddress: string;
        paymentSource?: "aella" | "external";
      };

      console.log(
        `[ToolExecutor] [User: ${userId}] onramp_ngn → ${JSON.stringify({
          fiatAmount,
          cryptoAmount,
          cryptoToken,
          asset,
          walletAddress,
        })}`,
      );

      let cardData;
      let summaryForAI: string;

      try {
        const cleanAsset = String(asset || "").toLowerCase();
        const isStellar = cleanAsset.includes("stellar");
        if (cleanAsset.includes("base") && cleanAsset.includes("usdt")) {
          throw new Error("USDT is not supported on Base. Please choose Solana or Ethereum for USDT.");
        }

        const cleanFiat = fiatAmount
          ? (parseAmountInput(fiatAmount) ?? 0)
          : 0;
        const cleanCrypto = cryptoAmount
          ? (parseAmountInput(cryptoAmount) ?? 0)
          : 0;
        if (!(cleanFiat > 0) && !(cleanCrypto > 0)) {
          throw new Error("Please specify the amount in Naira (fiatAmount) or crypto (cryptoAmount).");
        }

        const [nairaPerToken, stellarReady] = await Promise.all([
          getOnrampNairaPerToken(asset),
          isStellar ? canReceiveStellarUsdc(walletAddress) : true,
        ]);

        let amount: number;
        if (cleanFiat > 0) {
          amount = Math.round(cleanFiat);
        } else if (nairaPerToken) {
          amount = Math.round(cleanCrypto * nairaPerToken);
        } else {
          throw new Error("Couldn't get a live rate to price this deposit. Try again shortly.");
        }

        if (isNaN(amount) || amount <= 0) {
          throw new Error("Invalid onramp amount");
        }

        // Under the minimum: no order, just amounts that clear it. Skipped when there's no live rate.
        if (nairaPerToken && amount < onrampMinNaira(nairaPerToken)) {
          const token = (cryptoToken || asset.split(":")[1] || "USDC").toUpperCase();
          return {
            toolName: name,
            summaryForAI:
              `${onrampMinMessage(onrampMinNaira(nairaPerToken))} ₦${amount.toLocaleString("en-NG")} is below it, ` +
              "so no order was created. Ask them to pick an amount from the card.",
            cardHint: {
              type: "options",
              data: { options: onrampAmountOptions(asset, token, nairaPerToken, t) },
            },
            requiresConfirmation: false,
          };
        }

        // Centiiv can't deliver to a Stellar wallet that isn't activated with a USDC trustline.
        if (!stellarReady) {
          return {
            toolName: name,
            summaryForAI:
              "No order was created: their Stellar wallet isn't activated for USDC yet, so the deposit " +
              "couldn't land there. Offer USDC on Base or Solana from the card instead.",
            cardHint: {
              type: "options",
              data: { options: stellarOnrampFallbacks(amount, t) },
            },
            requiresConfirmation: false,
          };
        }

        // Prioritize the user's Jumpa Naira account unless they explicitly chose an external bank.
        if (paymentSource !== "external" && !environment.NGN_WITHDRAWALS_PAUSED) {
          const aellaAccount = await getActiveAellaNgnAccount(userId).catch(
            () => null,
          );
          if (aellaAccount) {
            const token = (
              cryptoToken ||
              asset.split(":")[1] ||
              "USDC"
            ).toUpperCase();
            const chainName = asset.split(":")[0] || "base";
            const useExactCryptoOutput = !(cleanFiat > 0) && cleanCrypto > 0;
            let quotedCrypto =
              cleanCrypto > 0
                ? String(cleanCrypto)
                : nairaPerToken
                  ? (amount / nairaPerToken).toFixed(4)
                  : "0";
            let quotedFiat = amount;

            if (isStellar) {
              if (cleanFiat > 0) {
                const q = await getCentiivQuote({
                  fromAsset: "NGN",
                  toAsset: "USDC",
                  amount: cleanFiat,
                }).catch(() => null);
                if (q?.estimatedReceivableAmount) {
                  quotedCrypto = Number(q.estimatedReceivableAmount).toFixed(4);
                }
              }
            } else {
              const q = await SwitchService.getQuote(
                useExactCryptoOutput ? cleanCrypto : amount,
                asset,
                useExactCryptoOutput ? { exactOutput: true } : undefined,
              ).catch(() => null);
              if (q?.success && q.data) {
                if (q.data.destination?.amount) {
                  quotedCrypto = String(q.data.destination.amount);
                }
                if (
                  useExactCryptoOutput &&
                  typeof q.data.source?.amount === "number" &&
                  q.data.source.amount > 0
                ) {
                  quotedFiat = Math.round(q.data.source.amount);
                }
              }
            }

            const aellaFee = calculateNgnWithdrawalFee(quotedFiat);
            const totalDebit = quotedFiat + aellaFee;
            const availableNaira = aellaAccount.balance;

            if (availableNaira >= totalDebit) {
              const chainLabel =
                chainName.charAt(0).toUpperCase() + chainName.slice(1);
              const externalReply = t.onramp.payElsewhereReply(
                cleanFiat > 0 ? `₦${quotedFiat}` : `${cleanCrypto}`,
                token,
                chainName,
              );
              const transferCard = {
                contact: {
                  name: t.onramp.buyToken(token),
                  handle: t.onramp.nairaFeeHandle(aellaFee.toLocaleString("en-NG")),
                },
                amount: {
                  caption: t.onramp.totalDebit,
                  value: `₦${totalDebit.toLocaleString("en-NG")}`,
                },
                prompt: t.onramp.receiveOn(quotedCrypto, token, chainLabel),
                options: [
                  {
                    symbol: "NGN",
                    balance: availableNaira.toLocaleString("en-NG"),
                    amount: totalDebit.toLocaleString("en-NG"),
                    selected: true,
                  },
                ],
                secondaryAction: {
                  label: t.onramp.payElsewhere,
                  reply: externalReply,
                },
              };

              return {
                toolName: name,
                summaryForAI:
                  `Ready to buy **${quotedCrypto} ${token}** on **${chainName}** using the user's **Jumpa Naira account** ` +
                  `(total debit **₦${totalDebit.toLocaleString("en-NG")}** including **₦${aellaFee.toLocaleString("en-NG")}** fee; ` +
                  `available balance **₦${availableNaira.toLocaleString("en-NG")}**). ` +
                  `Direct the user to review and confirm on the card, or tell them they can say "Pay from another bank" to pay from an external bank instead.`,
                cardHint: { type: "transfer", data: transferCard },
                transactionParams: {
                  type: "onramp_aella",
                  fiatAmount: String(quotedFiat),
                  aellaFee: String(aellaFee),
                  totalDebit: String(totalDebit),
                  cryptoAmount: quotedCrypto,
                  cryptoToken: token,
                  asset,
                  walletAddress,
                  useExactCryptoOutput,
                  cleanCrypto: cleanCrypto > 0 ? String(cleanCrypto) : undefined,
                },
                requiresConfirmation: true,
              };
            }

            // Insufficient Jumpa Naira balance: show funding details (with Aella bank name) + retry & external bank fallback.
            const shortfall = Math.ceil(totalDebit - availableNaira);
            const orderAmount =
              cleanFiat > 0 ? `₦${quotedFiat}` : `${cleanCrypto}`;
            const fundedReply = t.onramp.fundedReply(orderAmount, token, chainName);
            const externalReply = t.onramp.payElsewhereReply(
              orderAmount,
              token,
              chainName,
            );

            const fundedOption: ChatOption = {
              label: t.onramp.funded,
              description: t.onramp.fundedDescription,
              reply: fundedReply,
            };
            const payExternalOption: ChatOption = {
              label: t.onramp.payElsewhere,
              description: t.onramp.payElsewhereDescription(
                quotedFiat.toLocaleString("en-NG"),
              ),
              reply: externalReply,
            };

            return {
              toolName: name,
              summaryForAI:
                `Your **Jumpa Naira account** is **₦${shortfall.toLocaleString("en-NG")}** short — this needs ` +
                `**₦${totalDebit.toLocaleString("en-NG")}** (including **₦${aellaFee.toLocaleString("en-NG")}** fee) and your balance is ` +
                `**₦${availableNaira.toLocaleString("en-NG")}**. Fund your **Jumpa Naira account** using the details below and tap **I have funded my account**, or tap **Pay from another bank**.`,
              cardHint: aellaAccount.accountNumber
                ? {
                    type: "accounts",
                    data: {
                      title: t.nairaAccount.title,
                      account: {
                        lines: [
                          { label: t.common.bankName, value: aellaAccount.bankName },
                          {
                            label: t.common.accountName,
                            value: aellaAccount.accountName || "",
                          },
                        ],
                        field: {
                          caption: t.common.accountNumber,
                          value: aellaAccount.accountNumber,
                        },
                        action: { label: t.common.copy, kind: "copy" },
                      },
                      options: [fundedOption, payExternalOption],
                    },
                  }
                : {
                    type: "options",
                    data: { options: [fundedOption, payExternalOption] },
                  },
              requiresConfirmation: false,
            };
          }
        }

        let deposit: any;
        let reference: string;
        let destinationAmount: string;
        let providerName: "switch" | "centiiv";

        if (isStellar) {
          providerName = "centiiv";
          await connectDB();
          const userDoc = userId
            ? await User.findOne({ $or: [{ _id: userId }, { id: userId }] })
                .lean<{ name?: string; email?: string; phone?: string; phoneNumber?: string } | null>()
                .catch(() => null)
            : null;
          const res = await createCentiivOnramp({
            fiatAmount: amount,
            destinationAddress: walletAddress,
            senderName: userDoc?.name?.trim() || "Jumpa User",
            senderEmail: userDoc?.email?.trim() || "user@jumpa.cash",
            senderPhone:
              userDoc?.phone?.trim() ||
              userDoc?.phoneNumber?.trim() ||
              "0000000000",
            userId,
          });

          reference = res.id;
          const payBy = lagosTime(res.temporaryWallet?.expiresAt);
          deposit = { //centiiv returns accountNumber and not virtualAccountNumber..
            bank_name: res.temporaryWallet?.bankName || "",
            account_name: res.temporaryWallet?.accountName || "",
            account_number: res.temporaryWallet?.accountNumber || "",
            note: [
              ...(payBy ? [t.onramp.expiresAt(payBy)] : []),
              t.onramp.exactAmountNote,
            ],
          };

          if (cleanFiat > 0) {
            const quote = await getCentiivQuote({ fromAsset: "NGN", toAsset: "USDC", amount: cleanFiat });
            destinationAmount = Number(quote.estimatedReceivableAmount || "0").toFixed(4);
          } else {
            destinationAmount = String(cleanCrypto);
          }
        } else {
          providerName = "switch";
          const useExactCryptoOutput = !(cleanFiat > 0) && cleanCrypto > 0;
          const result = await SwitchService.initiateOnRamp(
            useExactCryptoOutput ? cleanCrypto : amount,
            asset,
            walletAddress,
            useExactCryptoOutput ? { exactOutput: true } : undefined,
          );
          console.log(
            `[ToolExecutor] [User: ${userId}] onramp_ngn ← Switch result: ${JSON.stringify(result)}`,
          );

          if (!result.success || !result.data) {
            throw new Error(result.message || "Switch onramp failed");
          }

          deposit = result.data.deposit;
          reference = result.data.reference;
          destinationAmount = String(result.data.destination.amount);
          if (useExactCryptoOutput) {
            const quotedFiat = result.data.deposit?.amount ?? result.data.source?.amount;
            if (typeof quotedFiat === "number" && quotedFiat > 0) {
              amount = quotedFiat;
            }
          }
        }

        // Record in ledger tied to authenticated user
        try {
          await createTransactionRecord(
            {
              userId,
              type: "ONRAMP",
              status: "PENDING",
              chain: mapAssetToTxChain(asset),
              network: "mainnet",
              fromAddress: isStellar ? "CENTIIV_NGN_BANK" : "SWITCH_NGN_BANK",
              toAddress: walletAddress,
              amount: destinationAmount,
              token: cryptoToken || asset.split(":")[1]?.toUpperCase() || "USDC",
              txHash: reference,
              feePaid: "0",
              rampDetails: {
                provider: providerName,
                fiatCurrency: "NGN",
                fiatAmount: amount,
                reference,
              },
              executedAt: new Date(),
            },
            { audit: await captureRequestAuditContext() },
          );
          console.log(
            `[ToolExecutor] [User: ${userId}] Transaction saved: ${reference}`,
          );
        } catch (dbErr: any) {
          console.warn(
            `[ToolExecutor] [User: ${userId}] DB record notice:`,
            dbErr.message,
          );
        }

        const finalFiatAmount = String(amount);
        cardData = {
          title: t.onramp.title,
          fiatAmount: finalFiatAmount,
          fiatCurrency: "NGN",
          cryptoAmount: destinationAmount,
          cryptoToken,
          bankName: deposit.bank_name,
          accountName: deposit.account_name,
          accountNumber: deposit.account_number,
          reference,
          asset,
          notes: deposit.note,
          status: "pending",
          provider: providerName,
        };

        summaryForAI =
          `Onramp initiated via ${isStellar ? "Centiiv" : "Switch"}. User should transfer ₦${amount.toLocaleString()} to ${deposit.bank_name} ` +
          `account ${deposit.account_number} (${deposit.account_name}). ` +
          `They will receive ${destinationAmount} ${cryptoToken} on ${asset.split(":")[0]}. ` +
          `Reference: ${reference}.` +
          (isStellar ? "" : switchFeeNoteForAI());

        return {
          toolName: name,
          summaryForAI,
          cardHint: { type: "onramp", data: cardData },
          transactionParams: {
            type: "onramp",
            fiatAmount: finalFiatAmount,
            fiatCurrency: "NGN",
            cryptoToken,
            asset,
          },
          requiresConfirmation: true,
        };
      } catch (err: any) {
        console.error(
          `[ToolExecutor] [User: ${userId}] onramp_ngn ✗ Error:`,
          err.message,
        );
        return {
          toolName: name,
          summaryForAI: `Failed to initiate onramp: ${err.message}`,
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }
    }

    // ── Onramp NGN Custom (e.g. NGN -> XLM) — powered by Centiiv + Jumpa Treasury Float Fulfillment
    case "onramp_ngn_custom": {
      const {
        fiatAmount,
        cryptoAmount,
        targetToken = "XLM",
        walletAddress,
        paymentSource,
      } = toolArgs as {
        fiatAmount?: string;
        cryptoAmount?: string;
        targetToken?: string;
        walletAddress?: string;
        paymentSource?: "aella" | "external";
      };

      console.log(
        `[ToolExecutor] [User: ${userId}] onramp_ngn_custom → ${JSON.stringify({
          fiatAmount,
          cryptoAmount,
          targetToken,
          walletAddress,
        })}`,
      );

      let cardData;
      let summaryForAI: string;

      try {
        const tokenUpper = (targetToken || "XLM").toUpperCase();
        if (tokenUpper !== "XLM") {
          throw new Error(`Currently only XLM is supported for custom onramp. Received: ${tokenUpper}`);
        }

        // 1. Resolve user's Stellar wallet address
        let recipientAddress = walletAddress || userCtx?.stellarAddress;
        let userName = "Jumpa User";
        let userEmail = "user@jumpa.cash";

        if (userId) {
          const [wallet, user] = await Promise.all([
            Wallet.findOne({ userId }),
            User.findOne({ $or: [{ _id: userId }, { id: userId }] }),
          ]);

          if (!recipientAddress && wallet) {
            recipientAddress = wallet.addresses?.xlm || wallet.address;
          }
          if (user) {
            if (user.name) userName = user.name;
            if (user.email) userEmail = user.email;
          }
        }

        if (!recipientAddress) {
          throw new Error("Unable to resolve your Stellar wallet address. Please ensure your wallet is initialized.");
        }

        // 2. Fetch live crypto rates (XLM/USD)
        const { tokens } = await getLiveRates();
        const xlmRate = tokens.find((t) => t.symbol.toUpperCase() === "XLM");
        const xlmUsdPrice = xlmRate?.usd && xlmRate.usd > 0 ? xlmRate.usd : 0.12;

        let cleanFiat: number;
        let finalCryptoAmount: string;
        let expectedUsdcAmount: number;

        const rawFiat = parseAmountInput(fiatAmount) ?? 0;
        const rawCrypto = parseAmountInput(cryptoAmount) ?? 0;

        const effectiveFee = environment.SWITCH_JUMPA_FEE;
        const feePct = effectiveFee / 100;

        if (rawFiat > 0) {
          cleanFiat = Math.round(rawFiat);
          // Query Centiiv NGN -> USDC
          const quote = await getCentiivQuote({ fromAsset: "NGN", toAsset: "USDC", amount: cleanFiat });
          expectedUsdcAmount = Number(quote.estimatedReceivableAmount || "0");
          if (isNaN(expectedUsdcAmount) || expectedUsdcAmount <= 0) {
            throw new Error("Unable to calculate USDC conversion from Centiiv");
          }
          // Compute XLM receivable (quote already deducts the configured aggregator fee)
          const receivableXlm = expectedUsdcAmount / xlmUsdPrice;
          finalCryptoAmount = receivableXlm.toFixed(4);
        } else if (rawCrypto > 0) {
          finalCryptoAmount = rawCrypto.toFixed(4);
          const neededUsdc = rawCrypto * xlmUsdPrice;
          // USDC -> NGN is Centiiv's sell rate (~3% cheaper), so it only seeds the guess; the buy quote sets the price.
          const sellQuote = await getCentiivQuote({
            fromAsset: "USDC",
            toAsset: "NGN",
            amount: neededUsdc,
          });
          cleanFiat = Math.ceil(
            Number(sellQuote.estimatedReceivableAmount || "0"),
          );
          if (!(cleanFiat > 0)) {
            throw new Error(
              "Unable to calculate NGN deposit amount from Centiiv",
            );
          }
          expectedUsdcAmount = 0;
          for (let attempt = 0; attempt < 3; attempt++) {
            const buyQuote = await getCentiivQuote({
              fromAsset: "NGN",
              toAsset: "USDC",
              amount: cleanFiat,
            });
            expectedUsdcAmount = Number(
              buyQuote.estimatedReceivableAmount || "0",
            );
            if (!(expectedUsdcAmount > 0)) {
              throw new Error(
                "Unable to calculate USDC conversion from Centiiv",
              );
            }
            if (expectedUsdcAmount >= neededUsdc) break;
            cleanFiat = Math.ceil(
              (cleanFiat * neededUsdc) / expectedUsdcAmount,
            );
          }
          if (expectedUsdcAmount < neededUsdc) {
            throw new Error(
              "Unable to price this XLM amount right now. Please try again.",
            );
          }
        } else {
          throw new Error("Please specify the deposit amount in Naira (fiatAmount) or XLM (cryptoAmount).");
        }

        if (isNaN(cleanFiat) || cleanFiat <= 0) {
          throw new Error("Invalid onramp fiat amount.");
        }

        // 3. Resolve Treasury Address for inbound Centiiv deposit
        const sponsorKey = getSponsorKeypair();
        if (!sponsorKey) {
          throw new Error("Jumpa Treasury key is not configured.");
        }
        const treasuryAddress = sponsorKey.publicKey();

        // Never take an order the treasury's XLM stock can't deliver.
        const availableXlm = await getTreasuryXlmForNewOrders();
        if (availableXlm === null) {
          return {
            toolName: name,
            summaryForAI:
              "Couldn't check Jumpa's XLM stock, so no order was created. Ask the user to try again in a minute.",
            cardHint: { type: "none" },
            requiresConfirmation: false,
          };
        }
        if (Number(finalCryptoAmount) > availableXlm) {
          const maxXlm = Math.floor(availableXlm);
          if (maxXlm < ONRAMP_MIN_USD / xlmUsdPrice) {
            return {
              toolName: name,
              summaryForAI:
                "Buying XLM is unavailable right now because Jumpa's XLM stock is low. No order was created. Tell the user to try again later.",
              cardHint: { type: "none" },
              requiresConfirmation: false,
            };
          }
          // Scaled from this quote and rounded down, so asking for it stays under the cap.
          const maxNaira =
            Math.floor((cleanFiat * maxXlm) / Number(finalCryptoAmount) / 100) *
            100;
          return {
            toolName: name,
            summaryForAI:
              `Jumpa's XLM stock is limited right now: the most this user can buy is ${maxXlm} XLM ` +
              `(about ₦${maxNaira.toLocaleString("en-NG")}), and they asked for ${finalCryptoAmount} XLM. ` +
              `No order was created. Tell them and offer to buy ${maxXlm} XLM instead.`,
            cardHint: { type: "none" },
            requiresConfirmation: false,
          };
        }

        // Prioritize the user's Jumpa Naira account unless they explicitly chose an external bank.
        if (paymentSource !== "external" && !environment.NGN_WITHDRAWALS_PAUSED) {
          const aellaAccount = await getActiveAellaNgnAccount(userId).catch(
            () => null,
          );
          if (aellaAccount) {
            const aellaFee = calculateNgnWithdrawalFee(cleanFiat);
            const totalDebit = cleanFiat + aellaFee;
            const availableNaira = aellaAccount.balance;

            if (availableNaira >= totalDebit) {
              const externalReply = t.onramp.payElsewhereReply(
                rawFiat > 0 ? `₦${cleanFiat}` : `${rawCrypto}`,
                tokenUpper,
              );
              const transferCard = {
                contact: {
                  name: t.onramp.buyToken(tokenUpper),
                  handle: t.onramp.nairaFeeHandle(aellaFee.toLocaleString("en-NG")),
                },
                amount: {
                  caption: t.onramp.totalDebit,
                  value: `₦${totalDebit.toLocaleString("en-NG")}`,
                },
                prompt: t.onramp.receiveOn(finalCryptoAmount, tokenUpper, "Stellar"),
                options: [
                  {
                    symbol: "NGN",
                    balance: availableNaira.toLocaleString("en-NG"),
                    amount: totalDebit.toLocaleString("en-NG"),
                    selected: true,
                  },
                ],
                secondaryAction: {
                  label: t.onramp.payElsewhere,
                  reply: externalReply,
                },
              };

              return {
                toolName: name,
                summaryForAI:
                  `Ready to buy **${finalCryptoAmount} ${tokenUpper}** on **Stellar** using the user's **Jumpa Naira account** ` +
                  `(total debit **₦${totalDebit.toLocaleString("en-NG")}** including **₦${aellaFee.toLocaleString("en-NG")}** fee; ` +
                  `available balance **₦${availableNaira.toLocaleString("en-NG")}**). ` +
                  `Direct the user to review and confirm on the card, or tell them they can say "Pay from another bank" to pay from an external bank instead.`,
                cardHint: { type: "transfer", data: transferCard },
                transactionParams: {
                  type: "onramp_aella_custom",
                  fiatAmount: String(cleanFiat),
                  aellaFee: String(aellaFee),
                  totalDebit: String(totalDebit),
                  cryptoAmount: finalCryptoAmount,
                  expectedUsdc: String(expectedUsdcAmount.toFixed(4)),
                  cryptoToken: tokenUpper,
                  asset: "stellar:native",
                  walletAddress: recipientAddress,
                  treasuryAddress,
                  userName,
                  userEmail,
                },
                requiresConfirmation: true,
              };
            }

            const shortfall = Math.ceil(totalDebit - availableNaira);
            const orderAmount = rawFiat > 0 ? `₦${cleanFiat}` : `${rawCrypto}`;
            const fundedReply = t.onramp.fundedReply(orderAmount, tokenUpper);
            const externalReply = t.onramp.payElsewhereReply(
              orderAmount,
              tokenUpper,
            );

            const fundedOption: ChatOption = {
              label: t.onramp.funded,
              description: t.onramp.fundedDescription,
              reply: fundedReply,
            };
            const payExternalOption: ChatOption = {
              label: t.onramp.payElsewhere,
              description: t.onramp.payElsewhereDescription(
                cleanFiat.toLocaleString("en-NG"),
              ),
              reply: externalReply,
            };

            return {
              toolName: name,
              summaryForAI:
                `Your **Jumpa Naira account** is **₦${shortfall.toLocaleString("en-NG")}** short — this needs ` +
                `**₦${totalDebit.toLocaleString("en-NG")}** (including **₦${aellaFee.toLocaleString("en-NG")}** fee) and your balance is ` +
                `**₦${availableNaira.toLocaleString("en-NG")}**. Fund your **Jumpa Naira account** using the details below and tap **I have funded my account**, or tap **Pay from another bank**.`,
              cardHint: aellaAccount.accountNumber
                ? {
                    type: "accounts",
                    data: {
                      title: t.nairaAccount.title,
                      account: {
                        lines: [
                          { label: t.common.bankName, value: aellaAccount.bankName },
                          {
                            label: t.common.accountName,
                            value: aellaAccount.accountName || "",
                          },
                        ],
                        field: {
                          caption: t.common.accountNumber,
                          value: aellaAccount.accountNumber,
                        },
                        action: { label: t.common.copy, kind: "copy" },
                      },
                      options: [fundedOption, payExternalOption],
                    },
                  }
                : {
                    type: "options",
                    data: { options: [fundedOption, payExternalOption] },
                  },
              requiresConfirmation: false,
            };
          }
        }

        // 4. Create Centiiv Onramp Order directed to Treasury
        const res = await createCentiivOnramp({
          fiatAmount: cleanFiat,
          destinationAddress: treasuryAddress,
          senderName: userName,
          senderEmail: userEmail,
          senderPhone: "0000000000",
          userId,
        });

        console.log(
          `[ToolExecutor] [User: ${userId}] Centiiv onramp response:`,
          JSON.stringify(res, null, 2),
        );

        const reference = res.id;
        const deposit = {
          bank_name: res.temporaryWallet?.bankName || "",
          account_name: res.temporaryWallet?.accountName || "",
          account_number: res.temporaryWallet?.accountNumber || "",
        };

        // 5. Record Transaction in MongoDB
        try {
          await createTransactionRecord(
            {
              userId,
              type: "ONRAMP",
              status: "PENDING",
              chain: "stellar",
              network: "mainnet",
              fromAddress: "CENTIIV_NGN_BANK",
              toAddress: recipientAddress,
              amount: finalCryptoAmount,
              token: tokenUpper,
              txHash: reference,
              feePaid: "0",
              rampDetails: {
                provider: "centiiv",
                fiatCurrency: "NGN",
                fiatAmount: cleanFiat,
                reference,
                fulfillmentAction: "CUSTOM_ONRAMP",
                targetToken: tokenUpper,
                expectedUsdc: String(expectedUsdcAmount.toFixed(4)),
                treasuryAddress,
                settlementStatus: "PENDING",
              },
              executedAt: new Date(),
            },
            { audit: await captureRequestAuditContext() },
          );
          console.log(
            `[ToolExecutor] [User: ${userId}] Custom onramp transaction saved: ${reference} (${finalCryptoAmount} ${tokenUpper})`,
          );
        } catch (dbErr: any) {
          console.warn(
            `[ToolExecutor] [User: ${userId}] DB record notice for custom onramp:`,
            dbErr.message,
          );
        }

        const finalFiatStr = String(cleanFiat);
        cardData = {
          title: t.onramp.customTitle(tokenUpper),
          fiatAmount: finalFiatStr,
          fiatCurrency: "NGN",
          cryptoAmount: finalCryptoAmount,
          cryptoToken: tokenUpper,
          bankName: deposit.bank_name,
          accountName: deposit.account_name,
          accountNumber: deposit.account_number,
          reference,
          asset: "stellar:native",
          // The card renders these as its instruction bullets, so they say what
          // the user has to do — the provider's own name is not an instruction.
          notes: [
            t.onramp.customExactNote(cleanFiat.toLocaleString()),
            t.onramp.customLockedNote(
              Number(finalCryptoAmount).toLocaleString("en-US", {
                maximumFractionDigits: 4,
              }),
              tokenUpper,
            ),
          ],
          status: "pending",
          provider: "centiiv",
        };

        summaryForAI =
          `Custom onramp initiated via Centiiv. User should transfer ₦${cleanFiat.toLocaleString()} to ${deposit.bank_name} ` +
          `account ${deposit.account_number} (${deposit.account_name}). ` +
          `Once the bank transfer confirms, Jumpa Treasury will instantly deliver ${finalCryptoAmount} ${tokenUpper} to their Stellar wallet (${recipientAddress}). ` +
          `Reference: ${reference}.`;

        return {
          toolName: name,
          summaryForAI,
          cardHint: { type: "onramp", data: cardData },
          transactionParams: {
            type: "onramp",
            fiatAmount: finalFiatStr,
            fiatCurrency: "NGN",
            cryptoToken: tokenUpper,
            asset: "stellar:native",
          },
          requiresConfirmation: true,
        };
      } catch (err: any) {
        console.error(
          `[ToolExecutor] [User: ${userId}] onramp_ngn_custom ✗ Error:`,
          err.message,
        );
        return {
          toolName: name,
          summaryForAI: `Failed to initiate custom onramp: ${err.message}`,
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }
    }

    // ── Offramp NGN — powered by Switch + Paystack Account Verification
    case "offramp_ngn": {
      let {
        cryptoAmount,
        fiatAmount,
        cryptoToken,
        asset,
        bankName,
        accountNumber,
        holderName,
        beneficiaryName,
        useAellaAccount,
      } = toolArgs as {
        cryptoAmount?: string;
        fiatAmount?: string;
        cryptoToken?: string;
        asset?: string;
        bankName?: string;
        accountNumber?: string;
        holderName?: string;
        beneficiaryName?: string;
        useAellaAccount?: boolean;
      };

      const activeAella = await getActiveAellaNgnAccount(userId).catch(
        () => null,
      );

      // Direct shortcut: user explicitly asked to cash out to their Jumpa Naira / Aella account
      const wantsJumpaNairaByText =
        useAellaAccount ||
        (!accountNumber &&
          /\b(jumpa\s*naira|naira\s*account|aella)\b/i.test(
            `${beneficiaryName || ""} ${bankName || ""}`,
          ));
      if (wantsJumpaNairaByText && activeAella?.accountNumber) {
        accountNumber = activeAella.accountNumber;
        bankName = activeAella.bankName;
        if (!holderName && activeAella.accountName) {
          holderName = activeAella.accountName;
        }
      }

      // Auto-resolve bank details if a beneficiary name is provided or accountNumber is a non-numeric contact name
      const potentialBeneficiary = beneficiaryName || (accountNumber && isNaN(Number(accountNumber)) ? accountNumber : undefined);
      if (potentialBeneficiary && userId && userId !== "UNKNOWN") {
        try {
          const found = await findSavedBeneficiaryByName(userId, potentialBeneficiary, "bank");
          if (found && found.details) {
            if (found.details.accountNumber) {
              accountNumber = found.details.accountNumber;
            }
            if (!bankName && found.details.bankName) {
              bankName = found.details.bankName;
            }
            if (!holderName && (found.details.accountName || found.name)) {
              holderName = found.details.accountName || found.name;
            }
          }
        } catch (err) {
          console.error("[ToolExecutor] Error finding bank beneficiary:", err);
        }
      }

      console.log(
        `[ToolExecutor] [User: ${userId}] offramp_ngn → ${JSON.stringify({
          cryptoAmount,
          fiatAmount,
          cryptoToken,
          asset,
          bankName,
          accountNumber,
          providedHolderName: holderName,
        })}`,
      );

      // Sent cash-outs still being paid out hold up the next once they reach the limit
      const inFlight = await findCashOutsAtLimit(userId);
      if (inFlight) {
        return {
          toolName: name,
          summaryForAI: `${describeCashOutsInFlight(inFlight)} Tell the user this, keep the amounts bold, and do not start a new cash-out.`,
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      let effectiveAsset = asset?.trim();
      let effectiveToken = cryptoToken?.trim();

      if (effectiveAsset && !effectiveToken) {
        effectiveToken = effectiveAsset.split(":")[1]?.toUpperCase() || "USDC";
      }

      // If token is specified without network/asset, check if user holds that token on exactly 1 offrampable network
      if (!effectiveAsset && effectiveToken) {
        const balances = await getCachedWalletBalances(userId);
        const matchingHoldings = (balances?.tokens || []).filter(
          (t) =>
            t.symbol.toUpperCase() === effectiveToken!.toUpperCase() &&
            Number(t.balance) > 0 &&
            isSellable(t),
        );

        if (matchingHoldings.length === 1) {
          const chain = networkToSwitchChain(matchingHoldings[0].network);
          if (chain) {
            effectiveAsset = `${chain}:${effectiveToken.toLowerCase()}`;
          }
        }
      }

      // ── The designed cash-out conversation: one chooser per missing detail,
      // so the user taps rather than being asked for token, network and bank in prose.
      let cleanedAccount = String(accountNumber || "")
        .trim()
        .replace(/\D/g, "");
      if (cleanedAccount.startsWith("234") && cleanedAccount.length === 13) {
        cleanedAccount = cleanedAccount.slice(3);
      }

      const collectedFlowParams = {
        cryptoAmount,
        fiatAmount,
        cryptoToken: effectiveToken,
        asset: effectiveAsset,
        bankName,
        accountNumber: cleanedAccount.length === 10 ? cleanedAccount : accountNumber,
        holderName,
        beneficiaryName,
        useAellaAccount,
      };

      if (!effectiveAsset || !effectiveToken) {
        const balances = await getCachedWalletBalances(userId);
        const allTokens = balances?.tokens || [];
        const relevantTokens = effectiveToken
          ? allTokens.filter(
            (t) => t.symbol.toUpperCase() === effectiveToken!.toUpperCase(),
          )
          : allTokens;
        const sources = fundingOptions(
          relevantTokens.length > 0 ? relevantTokens : allTokens,
          t,
        );

        if (sources.length > 0) {
          return {
            toolName: name,
            summaryForAI: "Which balance would you like to cash out from?",
            cardHint: { type: "options", data: { options: sources } },
            flowState: buildFlowState(name, collectedFlowParams, "funding_source"),
            requiresConfirmation: false,
          };
        }

        // Nothing sellable. Never fall back to a chain the user did not name —
        // quoting one reports an empty balance on a network they never chose.
        if (allTokens.length > 0) {
          // Testnet coins are not money. Listing them in a cash-out answer reads
          // as a balance the user could sell, so only mainnet holdings are named.
          const held = allTokens
            .filter((t) => !t.isTestnet && Number(t.balance) > 0)
            .map(
              (t) =>
                `**${formatBalance(t.balance)} ${t.symbol}**${t.network ? ` on ${t.network}` : ""}`,
            );
          const onTestnet = allTokens.some(
            (t) => t.isTestnet && Number(t.balance) > 0,
          );
          return {
            toolName: name,
            summaryForAI:
              "The user has nothing that can be cashed out to NGN. " +
              (held.length > 0
                ? `They hold ${held.join(", ")}. `
                : "Their mainnet wallets are empty. ") +
              (onTestnet
                ? "Any testnet balance they have is test money and can never be cashed out — do not quote it or convert it. "
                : "") +
              "Cash-out works from USDC on Base, Solana, Ethereum or Stellar, and USDT on Solana or Ethereum (mainnet only). " +
              "There is no exchange rate in this answer: state NO naira value and NO rate, because none was fetched. " +
              "Say so without naming one of those networks as if they had picked it, and offer to fund a wallet or swap into a sellable token.",
            cardHint: { type: "none" },
            requiresConfirmation: false,
          };
        }

        // Balances could not be read at all — ask which network rather than guessing.
        return {
          toolName: name,
          summaryForAI: "Which balance would you like to cash out from?",
          cardHint: { type: "options", data: { options: sellableAssets(t) } },
          flowState: buildFlowState(name, collectedFlowParams, "funding_source"),
          requiresConfirmation: false,
        };
      }

      if (cleanedAccount.length !== 10) {
        const saved = await lastPayoutAccount(userId).catch(() => null);
        const enterRow: ChatOption = {
          label: t.offramp.enterAnotherAccount,
          custom: true,
          placeholder: t.offramp.accountNumberPlaceholder,
        };

        // Prioritize the user's Jumpa Naira account first, while letting them override with another bank.
        if (activeAella?.accountNumber) {
          const overrideOptions: ChatOption[] = [];
          if (
            saved?.accountNumber &&
            saved.accountNumber !== activeAella.accountNumber
          ) {
            overrideOptions.push({
              label: saved.bankName || t.offramp.savedBankAccount,
              description: `${saved.accountName || ""} · ${saved.accountNumber}`.replace(/^\s*·\s*/, ""),
              reply: t.offramp.sendTo(saved.accountNumber, saved.bankName),
            });
          }
          overrideOptions.push(enterRow);

          return {
            toolName: name,
            summaryForAI:
              "Suggest cashing out to their **Jumpa Naira account** (do not mention Aella), or let them pick/enter another bank account.",
            cardHint: {
              type: "accounts",
              data: {
                title: t.nairaAccount.title,
                account: {
                  lines: [
                    { label: t.nairaAccount.account, value: t.nairaAccount.title },
                    {
                      label: t.common.accountName,
                      value: activeAella.accountName || "",
                    },
                  ],
                  field: {
                    caption: t.common.accountNumber,
                    value: activeAella.accountNumber,
                  },
                  action: {
                    label: t.common.confirm,
                    kind: "reply",
                    reply: t.nairaAccount.sendToIt,
                  },
                },
                options: overrideOptions,
              },
            },
            flowState: buildFlowState(name, collectedFlowParams, "payout_account"),
            requiresConfirmation: false,
          };
        }

        if (saved) {
          return {
            toolName: name,
            summaryForAI: "Where should I send the money?",
            cardHint: {
              type: "accounts",
              data: {
                title: t.offramp.savedAccountTitle,
                account: {
                  lines: [
                    { label: t.common.bankName, value: saved.bankName || "" },
                    { label: t.common.accountName, value: saved.accountName || "" },
                  ],
                  field: {
                    caption: t.common.accountNumber,
                    value: saved.accountNumber || "",
                  },
                  action: {
                    label: t.common.confirm,
                    kind: "reply",
                    reply: t.offramp.sendTo(saved.accountNumber, saved.bankName),
                  },
                },
                options: [enterRow],
              },
            },
            flowState: buildFlowState(name, collectedFlowParams, "payout_account"),
            requiresConfirmation: false,
          };
        }

        return {
          toolName: name,
          summaryForAI: "Where should I send the money?",
          cardHint: { type: "options", data: { options: [enterRow] } },
          flowState: buildFlowState(name, collectedFlowParams, "payout_account"),
          requiresConfirmation: false,
        };
      }

      if (!bankName?.trim()) {
        const candidates = await resolveBankCandidates(cleanedAccount);

        if (candidates.length > 0) {
          const options: ChatOption[] = candidates.map((entry) => ({
            label: entry.bank,
            description: entry.holder,
            reply: `${entry.bank}`,
          }));
          options.push({
            label: t.offramp.enterBankName,
            custom: true,
            placeholder: t.offramp.bankNamePlaceholder,
          });

          return {
            toolName: name,
            summaryForAI:
              candidates.length === 1
                ? `Found **${candidates[0].holder}** at **${candidates[0].bank}**. Ask the user to confirm the bank.`
                : `I found ${candidates.length} banks with the same account number.`,
            cardHint: { type: "options", data: { options } },
            flowState: buildFlowState(name, collectedFlowParams, "bank_name"),
            requiresConfirmation: false,
          };
        }
        // Nothing matched — fall through to the existing "bank name is required" error.
      }

      const targetAsset = effectiveAsset || asset || "base:usdc";
      const cleanTargetAsset = targetAsset.toLowerCase();
      const isStellar = cleanTargetAsset.includes("stellar");

      try {
        if (!bankName || !bankName.trim()) {
          throw new Error(
            "Bank name is required. Please provide your bank name (e.g. GTBank, Kuda, Access Bank, OPay, Zenith).",
          );
        }

        let cleanAccount = String(accountNumber || "")
          .trim()
          .replace(/\D/g, "");
        if (cleanAccount.startsWith("234") && cleanAccount.length === 13) {
          cleanAccount = cleanAccount.slice(3);
        }
        if (cleanAccount.length !== 10) {
          throw new Error(
            `Invalid account number "${accountNumber}". Nigerian bank account numbers must be exactly 10 digits.`,
          );
        }

        // 1. Identify Paystack bank
        const paystackBank = findPaystackBank(bankName);
        if (!paystackBank) {
          throw new Error(
            `Could not find bank matching "${bankName}". Please check the bank name (e.g. GTBank, Access Bank, Kuda, Zenith, OPay).`,
          );
        }

        console.log(
          `[ToolExecutor] [User: ${userId}] Matched Paystack Bank: "${paystackBank.name}" (${paystackBank.code})`,
        );

        // 2. Validate account number with Paystack to retrieve verified name
        const resolveRes = await validateAccountNumber(
          cleanAccount,
          paystackBank.code,
        );
        if (
          !resolveRes ||
          !resolveRes.status ||
          !resolveRes.data?.account_name
        ) {
          console.warn(
            `[ToolExecutor] [User: ${userId}] Paystack verification failed:`,
            resolveRes?.message,
          );
          throw new Error(
            `Could not verify account number ${cleanAccount} with ${paystackBank.name}. Please ensure the 10-digit account number and bank name are correct.`,
          );
        }

        const verifiedHolderName = resolveRes.data.account_name.trim();
        console.log(
          `[ToolExecutor] [User: ${userId}] ✅ Paystack account verified: "${verifiedHolderName}" (${cleanAccount})`,
        );

        // 3. Resolve Switch bank code for Switch offramp (never use Paystack bank code for Switch!)
        const switchBank =
          resolveBankCode(bankName) || resolveBankCode(paystackBank.name);

        if (!isStellar && !switchBank) {
          throw new Error(
            `Bank "${paystackBank.name}" could not be matched with our settlement partner (Switch). Please check bank name.`,
          );
        }

        if (switchBank) {
          console.log(
            `[ToolExecutor] [User: ${userId}] Matched Switch Bank: "${switchBank.name}" (${switchBank.code})`,
          );
        }

        const cleanCrypto = parseAmountInput(cryptoAmount) ?? 0;
        const cleanFiat = parseAmountInput(fiatAmount) ?? 0;

        let amount: number;
        let appliedRate: number | undefined;
        let useExactOutput = false;
        // Rates from the quote that met a typed naira amount; null until one has
        let nairaRates: OfframpRates | null = null;

        const targetToken =
          effectiveToken || cryptoToken || targetAsset.split(":")[1]?.toUpperCase() || "USDC";

        if (cleanTargetAsset.includes("base") && cleanTargetAsset.includes("usdt")) {
          throw new Error("USDT is not supported on Base. Please choose Solana or Ethereum for USDT.");
        }

        if (cleanCrypto > 0) {
          amount = cleanCrypto;
        } else if (cleanFiat > 0) {
          if (isStellar) {
            const seedQuote = await getCentiivQuote({ fromAsset: "USDC", toAsset: "NGN", amount: 1 });
            appliedRate = Number(seedQuote.rate);
            // Seed from net receivable per 1 USDC (includes Centiiv's deducted aggregator fee)
            // so the recipient's bank payout actually reaches cleanFiat instead of landing ~1% short.
            const netPerUsdc = Number(seedQuote.estimatedReceivableAmount) || appliedRate;
            amount = Math.ceil((cleanFiat / netPerUsdc) * 10000) / 10000;

            for (let attempt = 0; attempt < 2; attempt++) {
              const checkQuote = await getCentiivQuote({
                fromAsset: "USDC",
                toAsset: "NGN",
                amount,
              });
              const recv = Number(checkQuote.estimatedReceivableAmount || "0");
              if (!(recv > 0)) break;
              appliedRate = Number(checkQuote.rate) || appliedRate;
              if (recv >= cleanFiat) {
                nairaRates = offrampRates({ rate: appliedRate, destination: { amount: recv } }, amount);
                break;
              }
              amount = Math.ceil(((amount * cleanFiat) / recv) * 10000) / 10000;
            }
          } else {
            // Query Switch with exact_output=true so the recipient gets the exact requested NGN
            // and we know the exact crypto deposit (including fees) for balance & allowance checks.
            const quoteRes = await SwitchService.getOfframpQuote(
              cleanFiat,
              targetAsset,
              { exactOutput: true },
            );
            if (
              quoteRes.success &&
              quoteRes.data?.source?.amount &&
              quoteRes.data.source.amount > 0
            ) {
              amount = quoteRes.data.source.amount;
              appliedRate = quoteRes.data.rate;
              useExactOutput = true;
              nairaRates = offrampRates(
                { rate: appliedRate, destination: { amount: quoteRes.data.destination?.amount || cleanFiat } },
                amount,
              );
            } else {
              const rateRes = await SwitchService.getOfframpRate(targetAsset);
              if (!rateRes.success || !rateRes.rate) {
                throw new Error(
                  quoteRes.message ||
                    rateRes.message ||
                    "Failed to fetch live offramp rate for conversion",
                );
              }
              appliedRate = rateRes.rate;
              amount = parseFloat((cleanFiat / appliedRate).toFixed(4));
            }
          }
          if (amount <= 0) {
            throw new Error("Calculated crypto amount is too small. Please enter a higher amount.");
          }
          console.log(
            `[ToolExecutor] [User: ${userId}] Computed offramp crypto amount: ${amount} ${targetToken} for target ₦${cleanFiat.toLocaleString()} (Rate: ₦${appliedRate})`,
          );
        } else {
          throw new Error(
            "Please specify either the crypto amount to withdraw or the Naira amount you wish to receive.",
          );
        }

        // Check wallet balance to provide a clear error if insufficient
        let knownBalance: number | undefined;
        // A naira amount only needs its worth at the plain rate; fees the balance can't cover come out of it
        const nairaWorth = cleanFiat > 0 && nairaRates ? nairaRates : null;
        const needed = nairaWorth ? tokensForNaira(cleanFiat, nairaWorth.plain) : amount;
        const coversAmount = (bal: number) =>
          nairaWorth ? cleanFiat <= nairaForTokens(bal, nairaWorth.plain) : bal >= amount;
        try {
          let balances = await getCachedWalletBalances(userId);
          const targetChain = targetAsset.split(":")[0]?.toLowerCase();

          // Helper to match token on the specific target chain on mainnet
          const getTokenForChain = (b: typeof balances) =>
            b?.tokens?.find((t) => {
              if (t.isTestnet) return false;
              if (t.symbol.toUpperCase() !== targetToken.toUpperCase()) return false;
              const net = (t.network || "").toLowerCase();
              if (targetChain === "stellar") return net.includes("stellar");
              if (targetChain === "solana") return net.includes("solana");
              if (targetChain === "base") return net.includes("base");
              if (targetChain === "ethereum") return net.includes("ethereum") || (net.includes("mainnet") && !net.includes("stellar") && !net.includes("solana"));
              if (targetChain === "avalanche") return net.includes("avalanche");
              if (targetChain === "polygon") return net.includes("polygon");
              if (targetChain === "arbitrum") return net.includes("arbitrum");
              if (targetChain === "optimism") return net.includes("optimism");
              if (targetChain === "tron") return net.includes("tron");
              return false;
            });

          let tokenObj = getTokenForChain(balances);
          let currentBal = tokenObj ? Number(tokenObj.balance) || 0 : 0;

          // If cached balance is insufficient and token is tracked, force-refresh once to ensure fresh on-chain data
          if (tokenObj && currentBal < amount) {
            balances = await getCachedWalletBalances(userId, undefined, true);
            tokenObj = getTokenForChain(balances);
            currentBal = tokenObj ? Number(tokenObj.balance) || 0 : 0;
          }
          if (tokenObj) knownBalance = currentBal;

          const chainLabel = targetChain.charAt(0).toUpperCase() + targetChain.slice(1);
          console.log(
            `[ToolExecutor] [User: ${userId}] Balance check for ${targetAsset}: found ${currentBal} ${targetToken} on ${tokenObj?.network || chainLabel}, needed: ${needed}`,
          );

          if (tokenObj && !coversAmount(currentBal)) {
            // Only print a naira figure we actually have — with no rate fetched
            // this used to render a bare "₦".
            const naira = cleanFiat
              ? cleanFiat.toLocaleString()
              : appliedRate
                ? Math.round(amount * appliedRate).toLocaleString()
                : "";
            return {
              toolName: name,
              summaryForAI: `Insufficient balance: you have **${formatBalance(currentBal)} ${targetToken}** on **${chainLabel}**, but **${needed} ${targetToken}**${naira ? ` (approx. **₦${naira}**)` : ""} is required for this withdrawal. Keep every figure bold in your reply, and do not state any rate or naira value beyond the ones given here. Please fund your ${chainLabel} wallet or choose a smaller amount.`,
              cardHint: { type: "none" },
              requiresConfirmation: false,
            };
          } else if (!tokenObj) {
            console.log(
              `[ToolExecutor] [User: ${userId}] Balance check for ${targetAsset}: token not tracked in wallet balances, proceeding without blocking.`,
            );
          }
        } catch (balErr: any) {
          console.warn("[ToolExecutor] Balance pre-check notice:", balErr.message);
        }

        // Leave room for the network fee: a full balance sends what's left after it, a larger amount stops before Switch opens an order
        let feeNote = "";
        let allowance: OfframpAllowance | null = null;
        if (!isStellar) {
          const sender = await Wallet.findOne({ userId })
            .select("address addresses")
            .lean<{ address?: string; addresses?: Record<string, string> }>();
          allowance = sender
            ? await getOfframpAllowance(
                targetAsset,
                offrampSenderAddress(targetAsset, sender),
                userId,
              ).catch((err) => {
                console.warn("[ToolExecutor] Allowance check skipped:", err?.message);
                return null;
              })
            : null;
        }

        // Fees go on top from the balance, and come out of the amount only when it can't cover them; without a quote or balance it goes as typed
        const planBalance = isStellar ? knownBalance : allowance?.balance;
        const planSpendable = isStellar ? knownBalance : allowance?.max;
        let feePlan: CashOutPlan | null = null;
        if (cleanCrypto > 0 && planBalance !== undefined && planSpendable !== undefined) {
          const rates = await getOfframpRates(targetAsset, cleanCrypto);
          const plan = rates
            ? planTokenCashOut(cleanCrypto, rates, { balance: planBalance, spendable: planSpendable })
            : null;
          if (plan) {
            console.log(
              `[ToolExecutor] [User: ${userId}] offramp_ngn fees ${plan.feesFromAmount ? "from amount" : "on top"}: asked ${cleanCrypto}, sending ${plan.send} ${targetToken}`,
            );
            amount = plan.send;
            feePlan = plan;
            feeNote = chatCashOutFeeNote(cleanCrypto, plan, allowance?.fee ?? 0, targetToken);
          }
        } else if (nairaWorth && planBalance !== undefined && planSpendable !== undefined) {
          // The provider's figure decides whether the fees fit on top, not a re-rounded one
          const plan = planNairaCashOut(
            cleanFiat,
            nairaWorth,
            amount <= planSpendable ? UNLIMITED : { balance: planBalance, spendable: planSpendable },
          );
          if (plan) {
            console.log(
              `[ToolExecutor] [User: ${userId}] offramp_ngn fees ${plan.feesFromAmount ? "from amount" : "on top"}: asked ₦${cleanFiat}, sending ${plan.feesFromAmount ? plan.send : amount} ${targetToken}`,
            );
            // On top the provider's own figure is sent; from the amount, all that's spendable
            if (plan.feesFromAmount) {
              amount = plan.send;
              useExactOutput = false;
            }
            feePlan = plan;
            feeNote = chatNairaCashOutFeeNote(cleanFiat, plan, allowance?.fee ?? 0, targetToken);
          }
        }
        let feesFromAmount = Boolean(feePlan?.feesFromAmount);

        if (allowance && amount > allowance.max) {
          // The balance as formatBalance shows it, so "all of it" still counts after rounding down
          const shownBalance = Math.floor(allowance.balance * 100) / 100;
          const wholeBalance = cleanCrypto > 0 && amount >= shownBalance;
          if (!wholeBalance || allowance.max <= 0) {
            return {
              toolName: name,
              summaryForAI: `${describeOfframpShortfall(allowance)} Keep every figure bold in your reply and offer to cash out that amount instead.`,
              cardHint: { type: "none" },
              requiresConfirmation: false,
            };
          }
          amount = allowance.max;
          useExactOutput = false;
          feesFromAmount = true;
          feeNote = ` The **${allowance.fee} ${targetToken}** network fee was taken off their full balance, so **${amount} ${targetToken}** is being cashed out. Tell them this.`;
        }

        // 4. Initiate offramp order using the verified account name
        let deposit: any;
        let reference: string;
        let destinationAmount: number;
        let providerName: "switch" | "centiiv";

        if (isStellar) {
          providerName = "centiiv";
          const centiivBank = findCentiivBank(bankName) || findCentiivBank(paystackBank.name);
          if (!centiivBank) {
            throw new Error(`Bank account not found`);
          }

          const res = await createCentiivOfframp({
            amount: amount,
            bankCode: centiivBank.code,
            accountNumber: cleanAccount,
            accountName: verifiedHolderName,
            userId: userId,
          });

          reference = res.id;
          deposit = {
            amount: amount,
            totalAmount: amount,
            address: res.temporaryWallet.publicAddress,
          };
          if (nairaWorth && !feesFromAmount) {
            // The quote above already met the typed naira, and that is what the bank gets; a later quote only moves with the rate
            destinationAmount = cleanFiat;
          } else {
            const quoteRes = await getCentiivQuote({ fromAsset: "USDC", toAsset: "NGN", amount });
            const rawQuoteRate = appliedRate || Number(quoteRes.rate);
            const quotedReceivable = quoteRes.estimatedReceivableAmount
              ? Number(quoteRes.estimatedReceivableAmount)
              : parseFloat((amount * rawQuoteRate).toFixed(2));
            destinationAmount =
              cleanFiat > 0 && !feesFromAmount && Math.abs(quotedReceivable - cleanFiat) <= 1
                ? cleanFiat
                : parseFloat(quotedReceivable.toFixed(2));
          }
        } else {
          providerName = "switch";
          if (!switchBank) {
            throw new Error(`Bank "${paystackBank.name}" could not be matched with our settlement partner. Please check bank name.`);
          }
          const result = await SwitchService.initiateOfframp(
            useExactOutput ? cleanFiat : amount,
            targetAsset,
            {
              holder_name: verifiedHolderName,
              account_number: cleanAccount,
              bank_code: switchBank.code,
            },
            useExactOutput ? { exactOutput: true } : undefined,
          );

          console.log(
            `[ToolExecutor] [User: ${userId}] offramp_ngn ← Switch result: ${JSON.stringify(result)}`,
          );

          if (!result.success || !result.data) {
            throw new Error(result.message || "Switch offramp failed");
          }

          deposit = result.data.deposit;
          reference = result.data.reference;
          destinationAmount = result.data.destination.amount;
        }

        // Record in ledger tied to authenticated user
        try {
          await createTransactionRecord(
            {
              userId,
              type: "OFFRAMP",
              status: "PENDING",
              chain: mapAssetToTxChain(targetAsset),
              network: "mainnet",
              fromAddress: "USER_WALLET",
              toAddress: `${paystackBank.name} / ${cleanAccount} (${verifiedHolderName})`,
              amount: String(deposit.totalAmount || deposit.amount),
              token: targetToken,
              txHash: reference,
              feePaid: deposit.feeAmount ? String(deposit.feeAmount) : "0",
              rampDetails: {
                provider: providerName,
                fiatCurrency: "NGN",
                fiatAmount: destinationAmount,
                reference,
                verifiedAccountName: verifiedHolderName,
                bankName: paystackBank.name,
                accountNumber: cleanAccount,
                depositAddress: deposit.address,
              } as any,
              executedAt: new Date(),
            },
            { audit: await captureRequestAuditContext() },
          );
          console.log(
            `[ToolExecutor] [User: ${userId}] Transaction saved: ${reference}`,
          );
        } catch (dbErr: any) {
          console.warn(
            `[ToolExecutor] [User: ${userId}] DB record notice:`,
            dbErr.message,
          );
        }

        const isJumpaNairaDestination = Boolean(
          activeAella?.accountNumber &&
            cleanAccount === activeAella.accountNumber,
        );
        // Stays English: the confirm route saves it as the beneficiary's bank name.
        const displayBankName = isJumpaNairaDestination
          ? "Jumpa Naira account"
          : paystackBank.name;

        const cardData = {
          title: t.offramp.title,
          cryptoAmount: String(deposit.totalAmount || deposit.amount),
          cryptoToken: targetToken,
          fiatAmount: String(destinationAmount),
          fiatCurrency: "NGN",
          bankName: displayBankName,
          accountName: verifiedHolderName,
          accountNumber: cleanAccount,
          depositAddress: deposit.address,
          asset: targetAsset,
          reference,
          status: "pending",
          provider: providerName,
          feeAmount: deposit.feeAmount,
          feeRecipient: deposit.feeRecipient,
          fees: cashOutCardFees(
            Number(deposit.totalAmount || deposit.amount),
            feePlan?.serviceFee ?? 0,
            allowance?.fee ?? 0,
            feesFromAmount,
          ),
        };

        const destinationLabel = isJumpaNairaDestination
          ? `**Jumpa Naira account** (${cleanAccount})`
          : `**${verifiedHolderName}** (${paystackBank.name} - ${cleanAccount})`;

        let summaryForAI =
          `Offramp draft created for ${deposit.totalAmount || deposit.amount} ${cardData.cryptoToken} via ${isStellar ? "Centiiv" : "Switch"}. ` +
          `Destination: ${destinationLabel}. ` +
          `The user will receive **₦${destinationAmount.toLocaleString()}**. ` +
          `Ask the user to confirm to proceed with the withdrawal. Do NOT use emojis or tell them to click buttons.`;

        if (cleanFiat > 0 && appliedRate) {
          summaryForAI =
            `Offramp draft created: Based on your request for ₦${cleanFiat.toLocaleString()}, at the current rate of 1 ${cardData.cryptoToken} = ₦${appliedRate.toLocaleString()}, you will withdraw ${deposit.totalAmount || deposit.amount} ${cardData.cryptoToken}. ` +
            `Destination: ${destinationLabel}. ` +
            `The user will receive **₦${destinationAmount.toLocaleString()}**. ` +
            `Ask the user to confirm to proceed with the withdrawal. Do NOT use emojis or tell them to click buttons.`;
        }
        summaryForAI += feeNote;
        if (!isStellar) summaryForAI += switchFeeNoteForAI();

        return {
          toolName: name,
          summaryForAI,
          cardHint: { type: "offramp", data: cardData },
          transactionParams: {
            type: "offramp",
            cryptoAmount: String(deposit.totalAmount || deposit.amount),
            cryptoToken: cardData.cryptoToken,
            asset: targetAsset,
            bankName: displayBankName,
            accountNumber: cleanAccount,
            holderName: verifiedHolderName,
            depositAddress: deposit.address,
            reference,
            feeAmount: deposit.feeAmount,
            feeRecipient: deposit.feeRecipient,
          },
          requiresConfirmation: true,
        };
      } catch (err: any) {
        console.error(
          `[ToolExecutor] [User: ${userId}] offramp_ngn ✗ Error:`,
          err.message,
          JSON.stringify(
            {
              message: err.message,
              status: err.status,
              response: err.response,
              stack: err.stack,
            },
            null,
            2,
          ),
        );

        const isCentiivDown =
          err.isProviderOffline ||
          err.provider === "centiiv" ||
          err.message?.toLowerCase().includes("nodes are offline") ||
          err.message?.toLowerCase().includes("unreachable") ||
          err.message?.toLowerCase().includes("target provider") ||
          err.message?.toLowerCase().includes("temporarily offline") ||
          (cleanTargetAsset.includes("stellar") &&
            (err.status === 502 || err.status === 503 || err.status === 400));

        if (isCentiivDown) {
          const bridgeOptions: ChatOption[] = [
            {
              label: t.bridge.to("Solana"),
              description: t.offramp.bridgeDescription("Solana"),
              logo: "/coins/sol.webp",
              reply: t.offramp.bridgeReply("Solana"),
            },
            {
              label: t.bridge.to("Base"),
              description: t.offramp.bridgeDescription("Base"),
              logo: "/coins/base.webp",
              reply: t.offramp.bridgeReply("Base"),
            },
          ];

          return {
            toolName: name,
            summaryForAI:
              `Stellar bank cash-out service is temporarily unavailable because the settlement network is undergoing maintenance. ` +
              `CRITICAL INSTRUCTION FOR AI: ` +
              `1. Do NOT show raw technical errors or mention "Centiiv", "Switch", or "target provider nodes". ` +
              `2. Reassure the user that their funds and wallet balance are completely safe. ` +
              `3. Proactively recommend that they can bridge or swap their USDC to **Solana** (or **Base**) where bank withdrawals are working normally, so they can cash out to their bank account without delay. ` +
              `4. Ask if they would like to bridge their funds to **Solana** right now to complete the withdrawal, and direct them to the interactive options below.`,
            cardHint: { type: "options", data: { options: bridgeOptions } },
            requiresConfirmation: false,
          };
        }

        return {
          toolName: name,
          summaryForAI: `Failed to initiate offramp: ${err.message}`,
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }
    }

    // Live Exchange Rate for NGN Ramps (Switch)
    case "get_ramp_rate": {
      const { direction = "both", asset, token = "USDC" } = toolArgs as {
        direction?: "onramp" | "offramp" | "both";
        asset?: string;
        token?: string;
      };

      // Resolve asset identifier if not explicitly provided
      const upperToken = (token || "USDC").toUpperCase();
      const targetAsset =
        asset || (upperToken === "USDT" ? "solana:usdt" : "base:usdc");
      const tokenSymbol = upperToken === "USDT" ? "USDT" : "USDC";

      console.log(`[ToolExecutor] [User: ${userId}] get_ramp_rate →`, {
        direction,
        asset: targetAsset,
        token: tokenSymbol,
      });

      const isStellar = targetAsset.toLowerCase().includes("stellar");

      try {
        // Fee-inclusive rates, priced like the cards, so "rate × amount" matches what the card shows.
        let onrampRate: number | null = null;
        let offrampRate: number | null = null;
        let stellarRateOffline = false;

        if (direction === "onramp" || direction === "both") {
          if (isStellar) {
            try {
              onrampRate = await getCentiivBuyRate();
            } catch (centiivErr: any) {
              console.warn(`[ToolExecutor] Stellar onramp rate lookup failed, using benchmark:`, centiivErr.message);
              stellarRateOffline = true;
              onrampRate = await getSwitchBuyRate("base:usdc").catch(() => null);
            }
          } else {
            onrampRate = await getSwitchBuyRate(targetAsset);
          }
        }

        if (direction === "offramp" || direction === "both") {
          if (isStellar) {
            try {
              offrampRate = await getCentiivSellRate();
            } catch (centiivErr: any) {
              console.warn(`[ToolExecutor] Stellar offramp rate lookup failed, using benchmark:`, centiivErr.message);
              stellarRateOffline = true;
              offrampRate = await getSwitchSellRate("base:usdc").catch(() => null);
            }
          } else {
            offrampRate = await getSwitchSellRate(targetAsset);
          }
        }

        const lines: string[] = [];
        if (onrampRate) {
          lines.push(`Deposit (Buy ${tokenSymbol}): 1 ${tokenSymbol} = ₦${onrampRate.toLocaleString()}`);
        }
        if (offrampRate) {
          lines.push(`Withdrawal (Sell ${tokenSymbol} to Bank): 1 ${tokenSymbol} = ₦${offrampRate.toLocaleString()}`);
        }

        if (lines.length === 0) {
          throw new Error("Unable to fetch current rates from provider.");
        }

        let summaryForAI =
          `Current exchange rates for **${tokenSymbol}**:\n` +
          lines.join("\n") +
          `\nAll fees are already included in these rates${isStellar ? "" : jumpaSwitchFeeAside()}. ` +
          `Tell the user these exact rates clearly and concisely, and that fees are included. ` +
          `If they mention an amount, work it out from these rates and call it approximate: the card shows the exact figure. ` +
          `Never quote a rate without fees, and never suggest cancelling or recreating a card to get a better rate. ` +
          `Ask if they would like to proceed with a deposit or withdrawal.`;

        if (isStellar && stellarRateOffline) {
          summaryForAI +=
            `\nNote: Stellar cash-out service is temporarily undergoing network maintenance. The rates above reflect live Solana/Base pricing. Advise the user that they can bridge or swap their USDC to **Solana** or **Base** to cash out to their bank immediately.`;
        }

        return {
          toolName: name,
          summaryForAI,
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      } catch (err: any) {
        console.error(
          `[ToolExecutor] [User: ${userId}] get_ramp_rate ✗ Error:`,
          err.message,
        );

        const isCentiivDown =
          isStellar &&
          (err.isProviderOffline ||
            err.provider === "centiiv" ||
            err.message?.toLowerCase().includes("nodes are offline") ||
            err.message?.toLowerCase().includes("unreachable") ||
            err.message?.toLowerCase().includes("target provider") ||
            err.message?.toLowerCase().includes("temporarily offline"));

        if (isCentiivDown) {
          return {
            toolName: name,
            summaryForAI:
              `Stellar bank cash-out rates are temporarily unavailable due to network maintenance. ` +
              `However, withdrawals and rates on **Solana** and **Base** are active and fully operational. ` +
              `Inform the user that Stellar rates are temporarily offline for maintenance and recommend they consider withdrawing via **Solana** or **Base**.`,
            cardHint: { type: "none" },
            requiresConfirmation: false,
          };
        }

        return {
          toolName: name,
          summaryForAI: `Failed to fetch live rates: ${err.message}. Please try again shortly.`,
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }
    }

    // ── Claim Testnet Faucet (Friendbot)
    case "claim_faucet": {
      const providedAddress = String(toolArgs.walletAddress || "").trim();
      const targetAddress =
        providedAddress.startsWith("G") && providedAddress.length === 56
          ? providedAddress
          : userCtx.stellarAddress;

      if (!targetAddress || !targetAddress.startsWith("G")) {
        return {
          toolName: name,
          summaryForAI:
            "Cannot claim faucet: No valid Stellar public key (G...) found for your account.",
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      console.log(
        `[ToolExecutor] [User: ${userId}] claim_faucet requested for: ${targetAddress}`,
      );
      const res = await fundTestnetAccount(targetAddress);

      if (!res.success) {
        return {
          toolName: name,
          summaryForAI: `Faucet funding failed: ${res.message}. The testnet network may be busy.`,
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      logUserActivity({
        userId,
        action: "FAUCET_REQUESTED",
        details: { targetAddress, chain: "stellar", network: "testnet" },
      }).catch(() => { });

      // Fetch fresh testnet balance
      let newBalanceText = "10,000 XLM";
      try {
        const bal = await fetchStellarBalances(targetAddress);
        newBalanceText = `${bal.testnet.native} XLM`;
      } catch {
        // Fallback
      }

      return {
        toolName: name,
        summaryForAI:
          `Successfully funded your Stellar testnet wallet (${targetAddress.slice(0, 6)}...${targetAddress.slice(-4)}) with 10,000 testnet XLM via Friendbot. ` +
          `Your active testnet balance is now **${newBalanceText}**. Your wallet is active and ready for testnet transactions!`,
        cardHint: { type: "none" },
        requiresConfirmation: false,
      };
    }

    // ── Savings goal — interactive conversational wizard
    case "create_savings_goal": {
      const {
        category,
        name: rawGoalName,
        amount,
        durationDays,
        depositAmount,
      } = toolArgs as {
        category?: string;
        name?: string;
        amount?: string;
        durationDays?: number;
        depositAmount?: string;
      };

      const KNOWN_CATEGORIES = [
        "Rent",
        "Travel",
        "Groceries",
        "Transportation",
        "Others",
        "Other",
      ];
      let chosenCategory = storedCategory(category) ?? category?.trim();
      let goalName = rawGoalName?.trim();
      const translatedGoal = storedCategory(goalName);
      if (goalName && !chosenCategory && translatedGoal) {
        chosenCategory = translatedGoal;
        goalName = undefined;
      }

      // If user provided a name that matches one of the category chips and no category was specified
      if (
        goalName &&
        !chosenCategory &&
        KNOWN_CATEGORIES.some(
          (c) => c.toLowerCase() === goalName?.toLowerCase(),
        )
      ) {
        chosenCategory =
          KNOWN_CATEGORIES.find(
            (c) => c.toLowerCase() === goalName?.toLowerCase(),
          ) || goalName;
        goalName = undefined;
      }

      // Step 1: Category chooser if neither category nor specific goal name is known
      if (!chosenCategory && !goalName) {
        return {
          toolName: name,
          summaryForAI: "Absolutely. What are you saving for?",
          cardHint: {
            type: "options",
            data: { options: savingsCategories(t) },
          },
          requiresConfirmation: false,
        };
      }

      // Step 2: Goal name
      if (!goalName) {
        return {
          toolName: name,
          summaryForAI: "Nice. What would you like to call this goal?",
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      // Step 3: Target amount
      if (!amount?.trim()) {
        return {
          toolName: name,
          summaryForAI: `Got it, **${goalName}**. How much would you like to save?`,
          cardHint: {
            type: "options",
            data: { options: savingsAmounts(t) },
          },
          requiresConfirmation: false,
        };
      }

      // Step 4: Duration
      if (!durationDays) {
        return {
          toolName: name,
          summaryForAI: "When would you like to reach your goal?",
          cardHint: {
            type: "options",
            data: { options: savingsDurations(t) },
          },
          requiresConfirmation: false,
        };
      }

      // Step 5: Initial deposit
      if (
        depositAmount === undefined ||
        depositAmount === null ||
        depositAmount === ""
      ) {
        return {
          toolName: name,
          summaryForAI: `Would you like to make an initial deposit into **${goalName}** now?`,
          cardHint: {
            type: "options",
            data: { options: savingsInitialDeposits(t) },
          },
          requiresConfirmation: false,
        };
      }

      const target = parseAmountInput(amount) ?? Number.NaN;
      const initialDeposit = parseAmountInput(depositAmount) ?? 0;
      const weekly =
        Number.isFinite(target) && target > 0 && durationDays > 0
          ? `about **$${Math.ceil((target / durationDays) * 7).toLocaleString("en-US")} a week**`
          : "a steady amount each week";

      const actualBalance = await getActualUserBalance(
        userCtx.userId,
        userCtx.stellarAddress,
        "USDC",
      );

      const cardData = {
        contact: {
          name: goalName,
          handle: t.savings.goalHandle(
            chosenCategory || t.savings.fallbackCategory,
            durationDays,
          ),
          avatar: "savings",
        },
        amount: {
          caption:
            initialDeposit > 0
              ? t.savings.initialDeposit
              : t.savings.targetAmount,
          value:
            initialDeposit > 0
              ? `$${initialDeposit.toFixed(2)} USDC`
              : `$${target.toLocaleString("en-US")} USDC`,
        },
        prompt: t.savings.confirmCreate(goalName),
        options: [
          {
            symbol: "USDC",
            balance: actualBalance,
            amount: String(initialDeposit),
            selected: true,
          },
        ],
      };

      return {
        toolName: name,
        summaryForAI:
          `Proposal created for **${goalName}** (Target: **$${target.toLocaleString("en-US")}**, ` +
          `Duration: **${durationDays} days** — ${weekly}, Initial Deposit: **$${initialDeposit.toFixed(2)}**). ` +
          `Tell the user to confirm to set up the savings goal. Do NOT use emojis or instruct them to click buttons or enter PINs.`,
        cardHint: { type: "transfer", data: cardData },
        transactionParams: {
          type: "savings_create",
          name: goalName,
          category: chosenCategory || "Other",
          targetAmount: target,
          durationDays,
          depositAmount: initialDeposit,
        },
        requiresConfirmation: true,
      };
    }

    // ── List user's savings goals
    case "list_savings": {
      if (!userId || userId === "UNKNOWN") {
        return {
          toolName: name,
          summaryForAI: "Please log in to view your savings plans.",
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      const plans = await listSavingsPlansByUserId(userId);
      const activePlans = plans.filter((p) => p.status === "Active");

      if (activePlans.length === 0) {
        return {
          toolName: name,
          summaryForAI:
            "You do not have any active savings goals yet. Select below to set up your first goal.",
          cardHint: {
            type: "options",
            data: {
              options: [
                {
                  label: t.savings.createGoal,
                  reply: t.savings.createGoalReply,
                },
              ],
            },
          },
          requiresConfirmation: false,
        };
      }

      const chatPlans = activePlans.map((p) =>
        toChatPlan(p, t.savings.depositTo(p.name), t),
      );

      const totalSaved = activePlans.reduce(
        (acc, p) => acc + (p.currentAmount || 0),
        0,
      );

      return {
        toolName: name,
        summaryForAI:
          `You have **${activePlans.length} active savings goal${activePlans.length > 1 ? "s" : ""}** ` +
          `with a total balance of **$${totalSaved.toFixed(2)} USDC**. ` +
          `Tap a goal below to deposit into it, or select Create New Savings Goal.`,
        cardHint: {
          type: "plans",
          data: {
            plans: chatPlans,
            options: [
              {
                label: t.savings.createGoal,
                icon: "savings",
                reply: t.savings.createGoalReply,
              },
            ],
          },
        },
        requiresConfirmation: false,
      };
    }

    // ── Deposit / Top-up savings goal
    case "deposit_savings": {
      if (!userId || userId === "UNKNOWN") {
        return {
          toolName: name,
          summaryForAI: "Please log in to deposit into savings.",
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      const { planName, planId, amount } = toolArgs as {
        planName?: string;
        planId?: string;
        amount?: string;
      };

      const plans = await listSavingsPlansByUserId(userId);
      const activePlans = plans.filter(
        (p) => p.status === "Active" && p.kind !== "lock",
      );

      if (activePlans.length === 0) {
        return {
          toolName: name,
          summaryForAI:
            "You do not have any active flexible savings plans available for top-up. Would you like to create one?",
          cardHint: {
            type: "options",
            data: {
              options: [
                {
                  label: t.savings.createGoal,
                  icon: "savings",
                  reply: t.savings.createGoalReply,
                },
              ],
            },
          },
          requiresConfirmation: false,
        };
      }

      // Find selected plan
      let targetPlan = planId
        ? activePlans.find((p) => String(p._id) === planId)
        : planName
          ? activePlans.find(
            (p) => p.name.toLowerCase() === planName.toLowerCase(),
          ) ||
          activePlans.find((p) =>
            p.name.toLowerCase().includes(planName.toLowerCase()),
          )
          : undefined;

      // If multiple plans and none explicitly matched, present chooser
      if (!targetPlan) {
        if (activePlans.length === 1) {
          targetPlan = activePlans[0];
        } else {
          return {
            toolName: name,
            summaryForAI: "Which savings goal would you like to deposit into?",
            cardHint: {
              type: "plans",
              data: {
                plans: activePlans.map((p) =>
                  toChatPlan(p, t.savings.depositTo(p.name), t),
                ),
              },
            },
            requiresConfirmation: false,
          };
        }
      }

      // If amount not provided, show quick amounts chooser
      if (!amount?.trim()) {
        return {
          toolName: name,
          summaryForAI: `How much would you like to deposit into **${targetPlan.name}**?`,
          cardHint: {
            type: "options",
            data: { options: savingsDepositQuickAmounts(t) },
          },
          requiresConfirmation: false,
        };
      }

      const numAmount = parseAmountInput(amount) ?? Number.NaN;
      if (!Number.isFinite(numAmount) || numAmount <= 0) {
        return {
          toolName: name,
          summaryForAI: "Please enter a valid deposit amount.",
          cardHint: {
            type: "options",
            data: { options: savingsDepositQuickAmounts(t) },
          },
          requiresConfirmation: false,
        };
      }

      const actualBalance = await getActualUserBalance(
        userCtx.userId,
        userCtx.stellarAddress,
        "USDC",
      );

      const cardData = {
        contact: {
          name: targetPlan.name,
          handle: t.savings.progressHandle(
            (targetPlan.currentAmount || 0).toFixed(2),
            (targetPlan.targetAmount || 0).toFixed(2),
          ),
          avatar: "savings",
        },
        amount: {
          caption: t.savings.youllDeposit,
          value: `$${numAmount.toFixed(2)} USDC`,
        },
        prompt: t.savings.confirmDeposit(targetPlan.name),
        options: [
          {
            symbol: "USDC",
            balance: actualBalance,
            amount: String(numAmount),
            selected: true,
          },
        ],
      };

      return {
        toolName: name,
        summaryForAI:
          `Deposit proposal prepared for **$${numAmount.toFixed(2)} USDC** into **${targetPlan.name}**. ` +
          `Tell the user to confirm to proceed. Do NOT use emojis or instruct them to click buttons or enter PINs.`,
        cardHint: { type: "transfer", data: cardData },
        transactionParams: {
          type: "savings_deposit",
          planId: String(targetPlan._id),
          planName: targetPlan.name,
          amount: numAmount,
        },
        requiresConfirmation: true,
      };
    }

    // ── Withdraw from savings goal
    case "withdraw_savings": {
      if (!userId || userId === "UNKNOWN") {
        return {
          toolName: name,
          summaryForAI: "Please log in to withdraw from your savings.",
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      const { planName, planId, amount } = toolArgs as {
        planName?: string;
        planId?: string;
        amount?: string;
      };

      const plans = await listSavingsPlansByUserId(userId);
      const fundedPlans = plans.filter((p) => (p.currentAmount || 0) > 0);

      if (fundedPlans.length === 0) {
        return {
          toolName: name,
          summaryForAI:
            "You do not have any savings plans with an available balance to withdraw.",
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      let targetPlan = planId
        ? fundedPlans.find((p) => String(p._id) === planId)
        : planName
          ? fundedPlans.find(
            (p) => p.name.toLowerCase() === planName.toLowerCase(),
          ) ||
          fundedPlans.find((p) =>
            p.name.toLowerCase().includes(planName.toLowerCase()),
          )
          : undefined;

      if (!targetPlan) {
        if (fundedPlans.length === 1) {
          targetPlan = fundedPlans[0];
        } else {
          return {
            toolName: name,
            summaryForAI:
              "Which savings goal would you like to withdraw from?",
            cardHint: {
              type: "plans",
              data: {
                plans: fundedPlans.map((p) =>
                  toChatPlan(p, t.savings.withdrawFrom(p.name), t),
                ),
              },
            },
            requiresConfirmation: false,
          };
        }
      }

      const balance = targetPlan.currentAmount || 0;

      // If amount not provided, show options
      if (!amount?.trim()) {
        const withdrawOptions: ChatOption[] = [
          {
            label: t.savings.fullBalance(balance.toFixed(2)),
            reply: `$${balance.toFixed(2)}`,
          },
          {
            label: `50% ($${(balance * 0.5).toFixed(2)})`,
            reply: `$${(balance * 0.5).toFixed(2)}`,
          },
          {
            label: t.common.customAmount,
            custom: true,
            placeholder: t.savings.maxPlaceholder(balance.toFixed(2)),
          },
        ];
        return {
          toolName: name,
          summaryForAI: `How much would you like to withdraw from **${targetPlan.name}**? Available balance: **$${balance.toFixed(2)} USDC**.`,
          cardHint: {
            type: "options",
            data: { options: withdrawOptions },
          },
          requiresConfirmation: false,
        };
      }

      const numAmount = parseAmountInput(amount) ?? Number.NaN;
      if (!Number.isFinite(numAmount) || numAmount <= 0) {
        return {
          toolName: name,
          summaryForAI: "Please provide a valid withdrawal amount.",
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      if (numAmount > balance) {
        return {
          toolName: name,
          summaryForAI: `Requested amount (**$${numAmount.toFixed(2)}**) exceeds available balance of **$${balance.toFixed(2)} USDC** in **${targetPlan.name}**.`,
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      let penalty = 0;
      const now = new Date();
      if (
        targetPlan.kind === "lock" &&
        targetPlan.endDate &&
        now < new Date(targetPlan.endDate)
      ) {
        penalty = Number(
          (
            (numAmount * (targetPlan.penaltyFeePercent || 5)) /
            100
          ).toFixed(2),
        );
      }
      const netPayout = Number((numAmount - penalty).toFixed(2));

      const actualBalance = await getActualUserBalance(
        userCtx.userId,
        userCtx.stellarAddress,
        "USDC",
      );

      const cardData = {
        contact: {
          name: targetPlan.name,
          handle:
            penalty > 0
              ? t.savings.earlyPenalty(penalty.toFixed(2))
              : t.savings.netPayout(netPayout.toFixed(2)),
          avatar: "savings",
        },
        amount: {
          caption: t.savings.youllReceive,
          value: `$${netPayout.toFixed(2)} USDC`,
        },
        prompt: t.savings.confirmWithdraw(targetPlan.name),
        options: [
          {
            symbol: "USDC",
            balance: actualBalance,
            amount: String(netPayout),
            selected: true,
          },
        ],
      };

      return {
        toolName: name,
        summaryForAI:
          `Withdrawal proposal prepared for **$${numAmount.toFixed(2)} USDC** from **${targetPlan.name}** ` +
          `(Net payout: **$${netPayout.toFixed(2)} USDC**${penalty > 0 ? `, including early penalty of **$${penalty.toFixed(2)}**` : ""}). ` +
          `Tell the user to confirm to process the withdrawal. Do NOT use emojis or instruct them to click buttons or enter PINs.`,
        cardHint: { type: "transfer", data: cardData },
        transactionParams: {
          type: "savings_withdraw",
          planId: String(targetPlan._id),
          planName: targetPlan.name,
          amount: numAmount,
          penaltyFee: penalty,
          netPayout,
        },
        requiresConfirmation: true,
      };
    }

    // ── List Saved Beneficiaries
    case "list_beneficiaries": {
      const { type } = toolArgs as { type?: "bank" | "wallet" | "all" };
      const filterType = type === "all" ? undefined : type;

      try {
        const beneficiaries = await getUserBeneficiaries(userId, filterType, true, 10);
        if (beneficiaries.length === 0) {
          return {
            toolName: name,
            summaryForAI: "The user has no saved beneficiaries yet.",
            cardHint: { type: "none" },
            requiresConfirmation: false,
          };
        }

        const formatted = beneficiaries.map((b, idx) => {
          const star = b.isFavorite ? "★ " : "";
          if (b.type === "bank") {
            const bName = b.details?.bankName || "Bank";
            const acct = b.details?.accountNumber || b.identifier;
            return `${idx + 1}. ${star}${b.name} (${bName} - ${acct})`;
          } else {
            const chain = b.details?.chain || "stellar";
            const shortAddr =
              b.identifier.length > 16
                ? `${b.identifier.slice(0, 6)}...${b.identifier.slice(-4)}`
                : b.identifier;
            return `${idx + 1}. ${star}${b.name} (${shortAddr} on ${chain})`;
          }
        });

        return {
          toolName: name,
          summaryForAI: `User's saved beneficiaries (up to 10):\n${formatted.join("\n")}`,
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      } catch (err: any) {
        return {
          toolName: name,
          summaryForAI: `Failed to list beneficiaries: ${err.message}`,
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }
    }

    // ── Save Beneficiary
    case "save_beneficiary": {
      const {
        type,
        name: benName,
        identifier: rawIdentifier,
        accountNumber,
        bankName,
        bankCode,
        walletAddress,
        chain,
      } = toolArgs as {
        type: "bank" | "wallet";
        name: string;
        identifier?: string;
        accountNumber?: string;
        bankName?: string;
        bankCode?: string;
        walletAddress?: string;
        chain?: string;
      };

      if (!benName?.trim()) {
        return {
          toolName: name,
          summaryForAI: "Beneficiary name is required to save a contact.",
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      try {
        let identifier = rawIdentifier?.trim() || "";
        let details: Record<string, any> = {};

        if (type === "bank") {
          let resolvedBankCode = bankCode?.trim();
          let resolvedBankName = bankName?.trim();
          let resolvedAccount = accountNumber?.trim();

          if (!resolvedAccount && identifier) {
            if (identifier.includes(":")) {
              const parts = identifier.split(":");
              resolvedBankCode = resolvedBankCode || parts[0];
              resolvedAccount = parts[1];
            } else {
              resolvedAccount = identifier;
            }
          }

          if (resolvedBankName && !resolvedBankCode) {
            const ps = findPaystackBank(resolvedBankName);
            if (ps) resolvedBankCode = ps.code;
          }

          identifier = resolvedBankCode && resolvedAccount
            ? `${resolvedBankCode}:${resolvedAccount}`
            : resolvedAccount || identifier;

          details = {
            bankName: resolvedBankName || "Bank",
            bankCode: resolvedBankCode,
            accountNumber: resolvedAccount,
            accountName: benName.trim(),
          };
        } else {
          identifier = walletAddress?.trim() || identifier;
          if (identifier.includes(":")) {
            identifier = identifier.split(":")[1];
          }
          if ((identifier.startsWith("g") || identifier.startsWith("G")) && identifier.length === 56) {
            identifier = identifier.toUpperCase();
          }
          details = {
            walletAddress: identifier,
            chain: (chain || "stellar").toLowerCase(),
          };
        }

        if (!identifier) {
          return {
            toolName: name,
            summaryForAI: `Missing recipient identifier or account number to save ${type} beneficiary.`,
            cardHint: { type: "none" },
            requiresConfirmation: false,
          };
        }

        const saved = await saveBeneficiary(userId, {
          type,
          identifier,
          name: benName.trim(),
          isFavorite: false,
          details,
        });

        return {
          toolName: name,
          summaryForAI: `Successfully saved beneficiary "${saved.name}" (${type}: ${identifier}).`,
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      } catch (err: any) {
        return {
          toolName: name,
          summaryForAI: `Failed to save beneficiary: ${err.message}`,
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }
    }

    // ── Edit Beneficiary
    case "edit_beneficiary": {
      const { nameOrIdentifier, newName } = toolArgs as {
        nameOrIdentifier: string;
        newName: string;
      };

      if (!nameOrIdentifier?.trim() || !newName?.trim()) {
        return {
          toolName: name,
          summaryForAI: "Both current contact name and new name are required.",
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      try {
        const existing = await findSavedBeneficiaryByName(userId, nameOrIdentifier);
        if (!existing) {
          return {
            toolName: name,
            summaryForAI: `Could not find a saved beneficiary matching "${nameOrIdentifier}". Saved beneficiaries can be viewed by asking to list beneficiaries. Note that recents cannot be edited or renamed.`,
            cardHint: { type: "none" },
            requiresConfirmation: false,
          };
        }

        const updated = await updateBeneficiary(userId, String(existing._id), {
          name: newName.trim(),
        });

        return {
          toolName: name,
          summaryForAI: `Successfully renamed beneficiary from "${existing.name}" to "${updated?.name || newName.trim()}".`,
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      } catch (err: any) {
        return {
          toolName: name,
          summaryForAI: `Failed to edit beneficiary: ${err.message}`,
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }
    }

    // ── Delete Beneficiary
    case "delete_beneficiary": {
      const { nameOrIdentifier } = toolArgs as { nameOrIdentifier: string };

      if (!nameOrIdentifier?.trim()) {
        return {
          toolName: name,
          summaryForAI: "Name or identifier of the beneficiary to delete is required.",
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }

      try {
        const existing = await findSavedBeneficiaryByName(userId, nameOrIdentifier);
        if (!existing) {
          return {
            toolName: name,
            summaryForAI: `Could not find a saved beneficiary matching "${nameOrIdentifier}". Note that recents cannot be managed or deleted from chat.`,
            cardHint: { type: "none" },
            requiresConfirmation: false,
          };
        }

        const success = await deleteBeneficiary(userId, String(existing._id));
        if (success) {
          return {
            toolName: name,
            summaryForAI: `Successfully removed "${existing.name}" from saved beneficiaries.`,
            cardHint: { type: "none" },
            requiresConfirmation: false,
          };
        } else {
          return {
            toolName: name,
            summaryForAI: `Could not delete beneficiary "${nameOrIdentifier}".`,
            cardHint: { type: "none" },
            requiresConfirmation: false,
          };
        }
      } catch (err: any) {
        return {
          toolName: name,
          summaryForAI: `Failed to delete beneficiary: ${err.message}`,
          cardHint: { type: "none" },
          requiresConfirmation: false,
        };
      }
    }

    default:
      return {
        toolName,
        summaryForAI: `Unknown tool: ${toolName}. Could not execute.`,
        cardHint: { type: "none" },
        requiresConfirmation: false,
      };
  }
}
