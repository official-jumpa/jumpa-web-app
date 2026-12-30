"use client";

import { CloseDisc } from "@/components/send/flow/close-disc";
import { ReviewCard } from "@/components/send/flow/review-card";
import { Button } from "@/components/ui/button";
import { SheetPortal } from "@/components/ui/sheet-portal";
import { cn } from "@/lib/cn";
import type { QrConfirmState } from "@/lib/jumpa-recipient";
import { recipientHandle } from "@/lib/jumpa-send";

type Verified = Extract<QrConfirmState, { status: "verified" }>;

const STATUS_TONE = {
  verifying: "text-jumpa-plum-500",
  verified: "text-jumpa-success-800",
  error: "text-jumpa-danger",
} as const;

const statusLine = (state: QrConfirmState) => {
  if (state.status === "error") return state.message;
  return state.status === "verified"
    ? "Account verified ✓"
    : "Verifying account…";
};

/** Who a scanned Jumpa code belongs to, before any amount is entered. */
export function ConfirmRecipientSheet({
  state,
  onClose,
  onScanAgain,
  onContinue,
}: {
  state: QrConfirmState;
  onClose: () => void;
  onScanAgain: () => void;
  onContinue: (verified: Verified) => void;
}) {
  const verified = state.status === "verified" ? state : null;

  const rows = [
    { label: "Account holder", value: verified?.recipient.name, bar: "w-27.5" },
    {
      label: "Bank",
      value: verified ? "Jumpa wallet" : undefined,
      bar: "w-24",
    },
    {
      label: "Account number",
      value: verified ? recipientHandle(verified.recipient) : undefined,
      bar: "w-25",
    },
    { label: "Currency", value: verified?.currency, bar: "w-16" },
    ...(verified?.amount
      ? [
          {
            label: "Amount",
            value: Number(verified.amount).toLocaleString("en-US"),
          },
        ]
      : []),
  ];

  return (
    <SheetPortal look="recipient" onClose={onClose}>
      <div className="flex justify-end pr-4.5">
        <CloseDisc size="lg" onClick={onClose} />
      </div>
      <h2 className="mt-18 text-center text-2xl leading-8 font-bold text-jumpa-plum-950">
        Confirm recipient
      </h2>
      <p
        key={state.status}
        aria-live="polite"
        className={cn(
          "mt-1.75 animate-fade text-center text-body leading-5",
          STATUS_TONE[state.status],
        )}
      >
        {statusLine(state)}
      </p>

      {state.status === "error" ? (
        <div className="mt-10">
          <Button variant="sendStrong" size="recipient" onClick={onScanAgain}>
            Scan again
          </Button>
        </div>
      ) : (
        <>
          <div className="mt-3.5">
            <ReviewCard rows={rows} strong />
          </div>
          <div className="mt-4.5">
            <Button
              variant="sendStrong"
              size="recipient"
              disabled={!verified}
              onClick={() => verified && onContinue(verified)}
            >
              Continue
            </Button>
          </div>
        </>
      )}
    </SheetPortal>
  );
}
