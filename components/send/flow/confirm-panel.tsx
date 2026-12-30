import { PinDots } from "@/components/send/flow/pin-dots";
import { ReviewCard, type ReviewRow } from "@/components/send/flow/review-card";
import { SheetHeading } from "@/components/send/flow/sheet-heading";
import { cn } from "@/lib/cn";

/** Second step of the send sheet: check the details, then the PIN sends it. */
export function ConfirmPanel({
  rows,
  warning,
  pinLength,
  pinError,
  onBack,
}: {
  rows: readonly ReviewRow[];
  /** Said between the details and the PIN, e.g. that crypto can't be reversed. */
  warning?: string;
  pinLength: number;
  pinError: boolean;
  onBack: () => void;
}) {
  return (
    <div className="flex h-full flex-col px-3.75">
      <SheetHeading title="Confirm transfer" size="lg" onClose={onBack} />
      <div className={warning ? "mt-4.25" : "mt-5"}>
        <ReviewCard rows={rows} ruled />
      </div>
      {warning ? (
        <p className="mx-auto mt-2.75 flex h-7.5 shrink-0 items-center rounded-tile bg-jumpa-warning-100 px-7 text-u-2.75/4 text-jumpa-warning-800">
          {warning}
        </p>
      ) : null}

      <span className={cn("min-h-0", warning ? "flex-[27]" : "flex-[34]")} />
      <h3
        className={cn(
          "text-center text-u-3.75/4.5 font-medium transition-colors duration-200",
          pinError ? "text-jumpa-danger" : "text-jumpa-plum-950",
        )}
      >
        {pinError ? "Incorrect PIN" : "Enter your PIN"}
      </h3>
      <span className={cn("min-h-2", warning ? "flex-[18]" : "flex-[29]")} />
      <div className="flex justify-center">
        <PinDots filled={pinLength} error={pinError} />
      </div>
      <span className={cn("min-h-1.5", warning ? "flex-[6]" : "flex-[62]")} />
    </div>
  );
}
