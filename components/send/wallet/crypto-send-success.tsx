import { HashRow } from "@/components/send/flow/hash-row";
import { SendSuccess } from "@/components/send/flow/send-success";
import type { CryptoSend } from "@/hooks/use-crypto-send";
import { shortenAddress } from "@/lib/transfer";

/** A coin send that left the wallet. */
export function CryptoSendSuccess({
  send: { hash, amount, review },
  address,
}: {
  send: CryptoSend;
  address: string;
}) {
  return (
    <SendSuccess
      amount={amount}
      extra={hash ? <HashRow hash={hash} /> : null}
      details={[
        ...review,
        ...(hash
          ? [{ label: "Transaction hash", value: shortenAddress(hash, 6, 6) }]
          : []),
      ]}
      // The receipt is proof of payment, so it carries the address and hash in full.
      receiptRows={[
        ...review.map((row) =>
          row.label === "To" ? { ...row, value: address } : row,
        ),
        ...(hash
          ? [{ label: "Transaction hash", value: hash, accent: true }]
          : []),
      ]}
    />
  );
}
