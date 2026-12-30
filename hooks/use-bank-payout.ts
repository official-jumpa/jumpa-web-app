"use client";

import type { BankQuote } from "@/hooks/use-bank-quote";
import { type TransferOutcome, usePinTransfer } from "@/hooks/use-pin-transfer";
import type { BankForm } from "@/lib/bank-payout";
import { type PinReply, postWithPin } from "@/lib/pin-post";
import type { ReceiptRow } from "@/lib/receipt";

/** Shown when the reply can't be read: the transfer may still have gone through. */
const UNCONFIRMED =
  "We couldn't confirm this transfer. Check your transactions before trying again.";

type CashOutReply = {
  status?: string;
  fiatAmount?: number;
  cryptoAmount?: number | string;
  cryptoToken?: string;
};

export type BankPayout = {
  /** Naira the bank gets. */
  naira: number;
  /** What was cashed out for it, e.g. "10.5 USDC". */
  tokens?: string;
  pending: boolean;
  /** The rows as they were agreed to; the live ones move once the balance does. */
  review: ReceiptRow[];
};

type Outcome = TransferOutcome<BankPayout>;

const failed = (message: string): Outcome => ({
  kind: "failed",
  failure: { title: "Transfer Failed", message, retry: false },
});

const ended = (
  reply: Exclude<PinReply<unknown>, { kind: "ok" }>,
  fallback: string,
): Outcome => {
  if (reply.kind === "wrong-pin") return reply;
  return failed(
    reply.kind === "refused" ? reply.message || fallback : UNCONFIRMED,
  );
};

/** Sends a bank payout, from the Naira balance or by cashing out a token. */
export function useBankPayout({
  form,
  name,
  quote,
}: {
  form: BankForm;
  name: string;
  quote: BankQuote;
}) {
  const { review } = quote;
  const recipient = {
    accountNumber: form.account.trim(),
    bankName: form.bank.trim(),
  };

  const fromNaira = async (pin: string): Promise<Outcome> => {
    const reply = await postWithPin<unknown>("/api/v1/ngn-account/withdraw", {
      ...recipient,
      amount: quote.sends,
      accountName: name.trim(),
      pin,
    });
    if (reply.kind !== "ok") {
      return ended(reply, "Failed to process bank withdrawal.");
    }
    return {
      kind: "sent",
      result: { naira: quote.sends, pending: false, review },
    };
  };

  const cashOut = async (pin: string): Promise<Outcome> => {
    // The review only opens with a plan; this covers one that went away under it.
    if (!quote.plan) return failed("Check the amount and try again.");
    const reply = await postWithPin<CashOutReply>("/api/v1/exchange/offramp", {
      ...recipient,
      cryptoAmount: quote.plan.send,
      fiatAmount: quote.plan.bankGets,
      cryptoToken: form.asset,
      asset: quote.offrampAsset,
      holderName: name.trim(),
      pin,
    });
    if (reply.kind !== "ok") {
      return ended(reply, "Failed to process bank transfer.");
    }
    const { status, fiatAmount, cryptoAmount, cryptoToken } = reply.data;
    return {
      kind: "sent",
      result: {
        naira: Number(fiatAmount ?? quote.bankGets),
        tokens: `${cryptoAmount ?? quote.sends} ${cryptoToken || form.asset}`,
        pending: status === "PENDING",
        review,
      },
    };
  };

  return usePinTransfer(quote.fromNaira ? fromNaira : cashOut);
}
