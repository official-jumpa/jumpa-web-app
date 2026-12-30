"use client";

import { type CSSProperties, type ReactNode, useState } from "react";
import { NumericKeypad } from "@/components/auth/numeric-keypad";
import { AmountPanel } from "@/components/send/flow/amount-panel";
import { ConfirmPanel } from "@/components/send/flow/confirm-panel";
import { LoadingModal } from "@/components/ui/loading-modal";
import { ResultSheet } from "@/components/ui/result-sheet";
import { SheetPortal } from "@/components/ui/sheet-portal";
import { useAmountEntry } from "@/hooks/use-amount-entry";
import { useKeypadKeys } from "@/hooks/use-keypad-keys";
import { usePinEntry } from "@/hooks/use-pin-entry";
import type { PinTransfer } from "@/hooks/use-pin-transfer";
import type { SendQuote } from "@/lib/send-quote";

type Step = "amount" | "confirm";

/** Stable, so the sheet's Escape listener is not rebound on every render. */
const NOOP = () => {};

/** Which side each step slides in from. */
const SLIDE_FROM: Record<Step, string> = { amount: "-24px", confirm: "24px" };

/**
 * Amount, then review and PIN, over one keypad that never leaves the screen.
 * Shared by the bank and crypto flows, which own the figures and the sending.
 */
export function SendSheet({
  recipient,
  amount,
  onAmount,
  prefix,
  suffix,
  unitToggle,
  quote,
  warning,
  transfer,
  covered = false,
  onOpenSource,
  onClose,
}: {
  recipient: { title: string; detail: string };
  amount: string;
  onAmount: (amount: string) => void;
  /** "₦", before the figure. */
  prefix?: string;
  /** Ticker, after it. */
  suffix?: string;
  unitToggle?: ReactNode;
  quote: SendQuote;
  /** Said above the PIN, e.g. that crypto can't be reversed. */
  warning?: string;
  transfer: PinTransfer;
  /** Another sheet is on top: keys and Escape belong to that one. */
  covered?: boolean;
  onOpenSource: () => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>("amount");
  // The sheet itself rises on open, so only a change of step slides.
  const [moved, setMoved] = useState(false);
  const goTo = (next: Step) => {
    setMoved(true);
    setStep(next);
  };

  const { pending, pinError, failure } = transfer;
  const confirming = step === "confirm" && !failure;
  const entry = useAmountEntry({
    value: amount,
    limits: quote,
    onChange: onAmount,
    onContinue: () => goTo("confirm"),
  });
  const digits = usePinEntry({
    active: confirming,
    error: pinError,
    onRetry: transfer.clearPinError,
    onComplete: transfer.submit,
  });

  const pad = confirming ? digits : entry;
  const decimal = !confirming && !prefix && quote.decimals > 0;
  const locked = covered || pending || Boolean(failure);
  useKeypadKeys({ ...pad, decimal, enabled: !locked });

  const endFailure = (next: Step) => {
    transfer.clearFailure();
    goTo(next);
  };

  return (
    <>
      <SheetPortal look="flow" onClose={locked ? NOOP : onClose}>
        <div
          key={confirming ? "confirm" : "amount"}
          className={`h-102.75 shrink-0 ${moved ? "animate-slide-in" : ""}`}
          style={
            {
              "--slide-from": SLIDE_FROM[confirming ? "confirm" : "amount"],
            } as CSSProperties
          }
        >
          {confirming ? (
            <ConfirmPanel
              rows={quote.review}
              warning={warning}
              pinLength={digits.length}
              pinError={pinError}
              onBack={() => goTo("amount")}
            />
          ) : (
            <AmountPanel
              recipient={recipient}
              value={amount}
              prefix={prefix}
              suffix={suffix}
              bad={entry.low}
              note={quote.note}
              message={entry.message}
              unitToggle={unitToggle}
              source={quote.source}
              held={quote.held}
              onMax={quote.max ? entry.fillMax : undefined}
              onOpenSource={onOpenSource}
              onContinue={entry.submit}
              onCancel={onClose}
            />
          )}
        </div>

        <NumericKeypad
          size="lg"
          onDigit={pad.push}
          onBackspace={pad.backspace}
          disabled={pending}
          withDecimal={decimal}
          className="rounded-sheet border border-jumpa-black/4 bg-jumpa-white px-5.75 py-7.5"
        />
      </SheetPortal>

      {pending ? <LoadingModal label="Processing" caption /> : null}
      {failure ? (
        <ResultSheet
          title={failure.title}
          message={failure.message}
          onRetry={failure.retry ? () => endFailure("confirm") : undefined}
          onClose={() => endFailure("amount")}
        />
      ) : null}
    </>
  );
}
