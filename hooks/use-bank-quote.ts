"use client";

import { useFiatRates } from "@/hooks/use-fiat-rates";
import { useNairaBalance } from "@/hooks/use-naira-balance";
import { useOfframpAllowance } from "@/hooks/use-offramp-allowance";
import { useOfframpRate } from "@/hooks/use-offramp-rate";
import { findHolding, useWalletTokens } from "@/hooks/use-wallet-tokens";
import { bankLabel } from "@/lib/bank-logos";
import {
  type BankForm,
  type BankLookup,
  maxNairaPayout,
  NAIRA_NETWORK,
  nairaPayoutFee,
  PAYOUT_NETWORKS,
  plainNaira,
} from "@/lib/bank-payout";
import { formatNaira } from "@/lib/naira-deposit";
import {
  type CashOutPlan,
  cashOutFeeRows,
  FEES_FROM_AMOUNT,
  maxCashOutNaira,
  planNairaCashOut,
  planTokenCashOut,
  tokenFigure,
  tokensForNaira,
  UNLIMITED,
} from "@/lib/offramp-quote";
import type { ReceiptRow } from "@/lib/receipt";
import { networkLabel } from "@/lib/send-assets";
import type { SendQuote } from "@/lib/send-quote";
import { decimalsFor, FIAT_DECIMALS, usdEquivalent } from "@/lib/token-amount";

/** What the amount is typed in when cashing out a token. */
export type PayoutUnit = "token" | "naira";

export type BankQuote = SendQuote & {
  fromNaira: boolean;
  /** "base:usdc", for the cash-out; undefined when paid in Naira. */
  offrampAsset?: string;
  plan: CashOutPlan | null;
  /** Naira the bank gets, and what leaves the wallet for it. */
  bankGets: number;
  sends: number;
  /** The amount in the other unit, for when the sender switches. */
  convert: () => string;
};

const BALANCE_LOADING = "Getting your balance. One moment.";

/**
 * Every figure on a bank payout: what can be sent, what it costs and what the
 * bank gets, paid from the Naira balance or by cashing out a token.
 */
export function useBankQuote({
  form,
  lookup,
  amount,
  unit,
}: {
  form: BankForm;
  lookup: BankLookup;
  amount: string;
  unit: PayoutUnit;
}): BankQuote {
  const { asset, network } = form;
  const fromNaira = network === NAIRA_NETWORK;
  const typed = Number.parseFloat(amount) || 0;
  const { chain } = PAYOUT_NETWORKS[network];
  const offrampAsset = fromNaira
    ? undefined
    : `${chain}:${asset.toLowerCase()}`;

  const naira = useNairaBalance();
  const fiatRates = useFiatRates(fromNaira);
  const wallet = useWalletTokens({ enabled: !fromNaira });
  // Plain and after-fee rates, so the figures here match the payout.
  const {
    rates,
    loading,
    error: rateError,
    retry,
  } = useOfframpRate(offrampAsset);
  // On-chain balance less the gas sponsor's fee; null until loaded or where no fee applies.
  const allowance = useOfframpAllowance(offrampAsset);

  const rows = (middle: ReceiptRow[], source: string): ReceiptRow[] => [
    { label: "To", value: lookup.name ?? "—" },
    { label: "Account", value: `${bankLabel(form.bank)} • ${form.account}` },
    ...middle,
    { label: "From", value: source },
  ];

  if (fromNaira) {
    const fee = nairaPayoutFee(typed, lookup.internal);
    const perUsd = fiatRates?.NGN?.perUsd;
    const usd = usdEquivalent(typed, perUsd ? 1 / perUsd : undefined);
    const feeNote =
      typed > 0 || lookup.internal
        ? `Fee ${formatNaira(fee)}`
        : "Standard bank transfer fee applies";
    return {
      fromNaira,
      offrampAsset,
      plan: null,
      bankGets: typed,
      sends: typed,
      balance: naira.label,
      held: naira.label,
      source: "Naira wallet",
      max: naira.ready
        ? maxNairaPayout(naira.balance, lookup.internal)
        : undefined,
      available: naira.label ?? formatNaira(0),
      // Paying another Jumpa user is free, so the fee waits on whose account it is.
      blocked: !naira.ready
        ? BALANCE_LOADING
        : lookup.checking
          ? "Confirming the account. One moment."
          : undefined,
      note: usd ? `${usd} USD · ${feeNote}` : feeNote,
      decimals: FIAT_DECIMALS,
      convert: () => "",
      review: rows(
        [
          { label: "They get", value: plainNaira(typed) },
          { label: "Fee", value: formatNaira(fee) },
        ],
        "Naira wallet",
      ),
    };
  }

  const inNaira = unit === "naira";
  const holding = findHolding(
    wallet.tokens,
    asset,
    chain === "ethereum" ? "eth" : chain,
  );
  const balanceIn = allowance !== null || wallet.ready;
  // An unread balance can't rule an amount out; the server checks it again.
  const unread = !balanceIn && wallet.failed;
  const tokenBalance =
    allowance?.balance ?? holding?.balance ?? (unread ? UNLIMITED.balance : 0);
  const networkFee = allowance?.fee ?? 0;
  const spendable = allowance?.max ?? tokenBalance;
  const funds = { balance: tokenBalance, spendable };

  // Fees go on top. Where the balance can't cover them, all it can is sent with
  // the fees out of the amount, whether tokens or naira were typed.
  const planFor = inNaira ? planNairaCashOut : planTokenCashOut;
  const plan = rates ? planFor(typed, rates, funds) : null;
  // The same figures without the balance, so an amount over it still shows its price.
  const priced = plan ?? (rates ? planFor(typed, rates, UNLIMITED) : null);
  const sends = priced?.send ?? 0;
  const bankGets = priced?.bankGets ?? 0;

  // The whole balance: fees it can't cover come out of the amount.
  const ceiling = inNaira
    ? rates && maxCashOutNaira(rates, funds)
    : spendable > 0
      ? tokenBalance
      : 0;
  const max =
    ceiling !== undefined && (balanceIn || unread) && Number.isFinite(ceiling)
      ? ceiling
      : undefined;

  const rateLabel = rates ? `1 ${asset} ≈ ${plainNaira(rates.plain)}` : "—";
  const worth = inNaira
    ? `≈ ${tokenFigure(sends, asset)}`
    : `≈ ${plainNaira(bankGets)}`;
  const feeNote = plan?.feesFromAmount
    ? ` · ${FEES_FROM_AMOUNT}`
    : networkFee > 0
      ? ` · Network fee ${tokenFigure(networkFee, asset)}`
      : "";
  const priceNote = priced ? `${worth}${feeNote}` : rateLabel;
  const source = `${asset} on ${networkLabel(network)}`;
  const tokenLabel = Number.isFinite(tokenBalance)
    ? tokenFigure(tokenBalance, asset)
    : asset;

  return {
    fromNaira,
    offrampAsset,
    plan,
    bankGets,
    sends,
    balance: balanceIn ? tokenLabel : null,
    held: balanceIn ? tokenLabel.replace(` ${asset}`, "") : null,
    source,
    max,
    available: inNaira && max !== undefined ? plainNaira(max) : tokenLabel,
    // Continue waits for the rate, since every figure on the review comes from it.
    blocked: loading
      ? "Getting the latest rate. One moment."
      : (rateError ?? (balanceIn || unread ? undefined : BALANCE_LOADING)),
    onBlocked: rateError ? retry : undefined,
    lowBalanceError:
      networkFee > 0 && spendable <= 0
        ? `Insufficient balance. The ${networkFee} ${asset} network fee is more than your balance.`
        : undefined,
    note: loading ? "Getting rate…" : rates ? priceNote : "Rate unavailable",
    decimals: inNaira ? FIAT_DECIMALS : decimalsFor(asset),
    /**
     * The amount in the other unit. Naira: what the bank was shown getting.
     * Tokens: the amount before fees, so a round trip lands on the same naira.
     */
    convert: () => {
      const other = inNaira
        ? rates
          ? tokensForNaira(typed, rates.plain)
          : 0
        : bankGets;
      return other > 0 ? String(other) : "";
    },
    review: rows(
      [
        { label: "They get", value: plainNaira(bankGets) },
        { label: "Rate", value: rateLabel },
        ...cashOutFeeRows(priced, networkFee, asset),
      ],
      source,
    ),
  };
}
