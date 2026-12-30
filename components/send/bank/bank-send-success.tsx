import { SendSuccess } from "@/components/send/flow/send-success";
import type { BankPayout } from "@/hooks/use-bank-payout";
import { plainNaira } from "@/lib/bank-payout";

/** A bank payout that went through, or is on its way. */
export function BankSendSuccess({
  payout,
  name,
}: {
  payout: BankPayout;
  name: string;
}) {
  return (
    <SendSuccess
      title={payout.pending ? "Transfer Submitted" : "Successful"}
      amount={plainNaira(payout.naira)}
      subAmount={payout.tokens && `≈ ${payout.tokens}`}
      note={
        payout.pending ? (
          <>
            Your transfer is pending and being processed. Your money will arrive
            at <b className="font-bold">{name}</b> shortly
          </>
        ) : undefined
      }
      details={payout.review}
    />
  );
}
