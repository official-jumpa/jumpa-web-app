"use client";

import type { CryptoQuote } from "@/hooks/use-crypto-quote";
import { usePinTransfer } from "@/hooks/use-pin-transfer";
import { errorMessage, friendlyError } from "@/lib/errors";
import { postWithPin } from "@/lib/pin-post";
import type { ReceiptRow } from "@/lib/receipt";
import type { CryptoForm } from "@/lib/wallet-address";

export type CryptoSend = {
  hash?: string;
  /** The amount as typed, e.g. "25 USDT". */
  amount: string;
  /** The rows as they were agreed to; the live ones move once the balance does. */
  review: ReceiptRow[];
};

/** Sends a coin to a wallet address. */
export function useCryptoSend({
  form,
  amount,
  quote,
}: {
  form: CryptoForm;
  amount: string;
  quote: CryptoQuote;
}) {
  return usePinTransfer<CryptoSend>(async (pin) => {
    const reply = await postWithPin<{ data?: { txHash?: string } }>(
      "/api/v1/wallet/send",
      {
        recipient: form.address.trim(),
        amount,
        asset: form.asset,
        network: form.network,
        memo: form.memo,
        pin,
      },
    );
    if (reply.kind === "wrong-pin") return reply;
    if (reply.kind !== "ok") {
      const raw =
        reply.kind === "refused" ? reply.message : errorMessage(reply.cause);
      return { kind: "failed", failure: friendlyError(raw, "transfer") };
    }
    return {
      kind: "sent",
      result: {
        hash: reply.data.data?.txHash,
        amount: `${amount} ${form.asset}`,
        review: quote.review,
      },
    };
  });
}
