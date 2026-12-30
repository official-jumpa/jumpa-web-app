import type { ReactNode } from "react";
import { AmountFigure } from "@/components/send/flow/amount-figure";
import { RecipientCard } from "@/components/send/flow/recipient-card";
import { SourcePill } from "@/components/send/flow/source-pill";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";

/** First step of the send sheet: who, how much, and from where. */
export function AmountPanel({
  recipient,
  value,
  prefix,
  suffix,
  bad,
  note,
  message,
  unitToggle,
  source,
  held,
  onMax,
  onOpenSource,
  onContinue,
  onCancel,
}: {
  recipient: { title: string; detail: string };
  value: string;
  prefix?: string;
  suffix?: string;
  bad: boolean;
  /** Worth and fee, under the figure. */
  note: string;
  /** What is stopping Continue; takes the note's place so nothing moves. */
  message?: string;
  /** Switches between typing tokens and naira on a cash-out. */
  unitToggle?: ReactNode;
  source: string;
  held: string | null;
  /** Missing until the balance is known. */
  onMax?: () => void;
  onOpenSource: () => void;
  onContinue: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-col px-3.75">
      <RecipientCard {...recipient} />

      <div className="relative mt-7 flex h-4 items-center justify-center">
        <div className="absolute left-0">{unitToggle}</div>
        <span className="text-u-3.25/4 font-medium text-jumpa-plum-500">
          Amount to send
        </span>
        {onMax ? (
          <button
            type="button"
            onClick={onMax}
            className="tap absolute right-0 flex h-7.5 animate-fade items-center rounded-pill bg-jumpa-lavender-75 px-3.5 text-u-3/4 font-semibold text-jumpa-primary-750 active:scale-95"
          >
            Max
          </button>
        ) : null}
      </div>

      <div className="mt-1.5">
        <AmountFigure value={value} prefix={prefix} suffix={suffix} bad={bad} />
      </div>

      <div className="flex h-10.5 shrink-0 items-center justify-center text-center">
        {message ? (
          <FieldError>{message}</FieldError>
        ) : (
          <p className="text-u-3.5/4.5 text-jumpa-plum-500">{note}</p>
        )}
      </div>

      <div className="mt-1 flex justify-center">
        <SourcePill source={source} held={held} onOpen={onOpenSource} />
      </div>

      <div className="mt-5">
        <Button variant="send" size="send" onClick={onContinue}>
          Continue
        </Button>
      </div>
      <button
        type="button"
        onClick={onCancel}
        className="tap mx-auto mt-2.5 px-6 py-2 text-u-3.5/4.5 font-medium text-jumpa-plum-500 active:scale-95"
      >
        Cancel
      </button>
    </div>
  );
}
