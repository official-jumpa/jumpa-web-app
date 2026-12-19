/**
 * Cash-out maths shared by the screens and the chat. Fees go on top of the
 * amount; they come out of it only where the balance can't cover them.
 */

/** Tokens the rate quote is priced on; clears every provider's minimum. */
export const OFFRAMP_QUOTE_SAMPLE = 10;

/** How far below the plain rate the payout must sit before it counts as a fee. */
const FEE_TOLERANCE = 0.0001;
/** A wider gap means the plain rate is in another unit, so it isn't trusted as a fee. */
const MAX_FEE_SHARE = 0.1;

/** Token figures are worked to 4 places; the offset keeps float noise from adding a step. */
const ceilTokens = (n: number) => Math.ceil(n * 1e4 - 1e-6) / 1e4;
const floorTokens = (n: number) => Math.floor(n * 1e4 + 1e-6) / 1e4;
/** Clears float noise from a sum without moving a real decimal. */
export const roundTokens = (n: number) => Number(n.toFixed(6));

/** The part of a provider quote this file reads. */
type OfframpQuoteReply = {
  rate?: number | string;
  destination?: { amount?: number | string };
};

export type OfframpRates = {
  /** Naira paid out per token, after every fee. */
  net: number;
  /** Naira per token before the service fee: what an amount is worth. */
  plain: number;
  /** True when the provider's plain rate is higher, so a fee is inside `net`. */
  feeIncluded: boolean;
};

/** Rates from a quote for `tokens`; null when the reply has neither a payout nor a rate. */
export function offrampRates(
  reply: OfframpQuoteReply,
  tokens: number = OFFRAMP_QUOTE_SAMPLE,
): OfframpRates | null {
  const raw = Number(reply.rate);
  // Some providers quote tokens per naira.
  const quoted = raw > 0 && raw < 1 ? 1 / raw : raw;
  const payout = Number(reply.destination?.amount);

  if (payout > 0 && tokens > 0) {
    const net = payout / tokens;
    const share = quoted > 0 ? 1 - net / quoted : 0;
    const feeIncluded = share > FEE_TOLERANCE && share <= MAX_FEE_SHARE;
    return { net, plain: feeIncluded ? quoted : net, feeIncluded };
  }
  // No payout in the reply: the plain rate, which overstates what arrives.
  return quoted > 0 ? { net: quoted, plain: quoted, feeIncluded: false } : null;
}

/** Whole naira the bank gets for `tokens`. */
export function nairaForTokens(tokens: number, netRate: number): number {
  if (!(tokens > 0) || !(netRate > 0)) return 0;
  return Math.floor(tokens * netRate);
}

/** Tokens to send so the bank gets at least `naira`, rounded up to 4 places. */
export function tokensForNaira(naira: number, netRate: number): number {
  if (!(naira > 0) || !(netRate > 0)) return 0;
  return ceilTokens(naira / netRate);
}

export type CashOutPlan = {
  /** Tokens paid to the provider: the amount plus the service fee. */
  send: number;
  /** Naira the bank gets for `send`. */
  bankGets: number;
  /** The service fee inside `send`, in tokens. */
  serviceFee: number;
  /** True when the balance couldn't cover the fees on top, so they came out of the amount. */
  feesFromAmount: boolean;
};

/** No balance limit, for pricing an amount the balance can't cover. */
export const UNLIMITED = {
  balance: Number.POSITIVE_INFINITY,
  spendable: Number.POSITIVE_INFINITY,
} as const;

/** The service fee inside `send` tokens, to 4 places. */
function serviceFeeIn(send: number, rates: OfframpRates): number {
  return Math.max(
    0,
    roundTokens(floorTokens(send * (1 - rates.net / rates.plain))),
  );
}

/**
 * Cashing out `tokens` with the service fee on top, so the bank gets their full
 * worth. Where that doesn't fit in `spendable` (the balance less any network
 * fee), everything spendable is sent and the fees come out of the amount.
 * Null when `tokens` is more than the balance or nothing is spendable.
 */
export function planTokenCashOut(
  tokens: number,
  rates: OfframpRates,
  wallet: { balance: number; spendable: number },
): CashOutPlan | null {
  if (!(tokens > 0) || !(rates.net > 0) || tokens > wallet.balance) {
    return null;
  }
  const fee =
    rates.plain > rates.net
      ? ceilTokens(tokens * (rates.plain / rates.net - 1))
      : 0;
  const onTop = roundTokens(tokens + fee);
  if (onTop <= wallet.spendable) {
    return {
      send: onTop,
      bankGets: nairaForTokens(onTop, rates.net),
      serviceFee: fee,
      feesFromAmount: false,
    };
  }

  const send = floorTokens(wallet.spendable);
  if (!(send > 0)) return null;
  return {
    send,
    bankGets: nairaForTokens(send, rates.net),
    serviceFee: serviceFeeIn(send, rates),
    feesFromAmount: true,
  };
}

/** Cashing out so the bank gets exactly `naira`, fees on top; null when `spendable` can't cover it. */
export function planNairaCashOut(
  naira: number,
  rates: OfframpRates,
  spendable: number,
): CashOutPlan | null {
  const send = tokensForNaira(naira, rates.net);
  if (!(send > 0) || send > spendable) return null;
  return {
    send,
    bankGets: naira,
    serviceFee: serviceFeeIn(send, rates),
    feesFromAmount: false,
  };
}

/** Said beside the payout when the balance couldn't cover the fees on top. */
export const FEES_FROM_AMOUNT = "fees taken from this amount";

export type FeeRow = { label: string; value: string };

const tokenFigure = (n: number, token: string) =>
  `${n.toLocaleString("en-US", { maximumFractionDigits: 6 })} ${token}`;

/** A cash-out review's fee rows: each fee, then everything that leaves the balance. */
export function cashOutFeeRows(
  plan: CashOutPlan | null,
  networkFee: number,
  token: string,
): FeeRow[] {
  const serviceFee = plan?.serviceFee ?? 0;
  if (!(serviceFee > 0) && !(networkFee > 0)) return [];
  return [
    ...(serviceFee > 0
      ? [{ label: "Service fee", value: tokenFigure(serviceFee, token) }]
      : []),
    ...(networkFee > 0
      ? [{ label: "Network fee", value: tokenFigure(networkFee, token) }]
      : []),
    ...(plan
      ? [
          {
            label: "Total from balance",
            value: tokenFigure(roundTokens(plan.send + networkFee), token),
          },
        ]
      : []),
  ];
}

/** What the chat tells the bot about a token cash-out's fees; "" when they change nothing. */
export function chatCashOutFeeNote(
  asked: number,
  plan: CashOutPlan,
  networkFee: number,
  token: string,
): string {
  const fees = [
    plan.serviceFee > 0 && `the **${plan.serviceFee} ${token}** service fee`,
    networkFee > 0 && `the **${networkFee} ${token}** network fee`,
  ]
    .filter(Boolean)
    .join(" and ");
  if (!fees) return "";
  if (plan.feesFromAmount) {
    return ` Their balance can't cover the fees on top of **${asked} ${token}**, so the fees (${fees}) come out of the amount and their whole balance is used: **${plan.send} ${token}** is being cashed out. Tell them this.`;
  }
  if (!(plan.serviceFee > 0)) return "";
  return ` Fees are added on top of the **${asked} ${token}** they asked for, not taken from it: the fees (${fees}) come from the rest of their balance, so **${plan.send} ${token}** is being cashed out and the bank gets the full value of **${asked} ${token}**. Tell them this.`;
}
