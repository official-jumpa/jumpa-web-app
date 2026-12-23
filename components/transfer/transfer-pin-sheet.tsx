"use client";

import { useEffect, useRef } from "react";
import { NumericKeypad } from "@/components/auth/numeric-keypad";
import { PinDisplay } from "@/components/auth/pin-display";
import { useTranslations } from "@/components/i18n/locale-provider";
import { LoadingModal } from "@/components/ui/loading-modal";
import { SheetPortal } from "@/components/ui/sheet-portal";
import { useKeypadKeys } from "@/hooks/use-keypad-keys";
import { usePinInput } from "@/hooks/use-pin-input";
import { COMMON_TEXT } from "@/lib/i18n/common";

const PIN_LENGTH = 4;

/** Stable, so the sheet's Escape listener is not rebound on every render. */
const NOOP = () => {};

/**
 * Authorises a transfer. The title carries the error — the design shows
 * "Incorrect PIN" with the slots in red, not a separate screen. Once the last
 * digit is in, `pending` locks the sheet and covers the screen with the loader,
 * so nobody walks away from a transaction mid-flight.
 */
export function TransferPinSheet({
  length = PIN_LENGTH,
  error,
  pending,
  pendingLabel,
  zIndexClass,
  onComplete,
  onRetry,
  onClose,
}: {
  length?: number;
  error?: boolean;
  /** The transaction is in flight: pad locked, progress shown, no way out. */
  pending?: boolean;
  pendingLabel?: string;
  zIndexClass?: string;
  /** Fires on the last digit; the caller decides what happens next. */
  onComplete: (pin: string) => void;
  /** Fires on the first keypress after a rejection, to clear `error`. */
  onRetry?: () => void;
  onClose: () => void;
}) {
  const t = useTranslations(COMMON_TEXT).pinSheet;
  const pin = usePinInput(length);
  const submitted = useRef<string | null>(null);
  const rejected = useRef(false);

  useEffect(() => {
    if (pin.complete && submitted.current !== pin.value) {
      submitted.current = pin.value;
      onComplete(pin.value);
    }
  }, [pin.complete, pin.value, onComplete]);

  useEffect(() => {
    if (error) {
      rejected.current = true;
      submitted.current = null;
      pin.clear();
    }
  }, [error]);

  // If the user starts typing after an error, reset the error state.
  const restart = () => {
    if (!rejected.current) return false;
    rejected.current = false;
    submitted.current = null;
    onRetry?.();
    return true;
  };

  const push = (digit: string) => {
    restart();
    pin.push(digit);
  };

  const backspace = () => {
    if (!restart()) pin.backspace();
  };

  const set = (next: string) => {
    restart();
    pin.set(next);
  };

  useKeypadKeys({ push, backspace, set, enabled: !pending });

  const title = error && !pending ? t.incorrectPin : t.enterPin;

  return (
    <>
      <SheetPortal
        onClose={pending ? NOOP : onClose}
        zIndexClass={zIndexClass}
        className="px-6 pt-6 pb-7.5"
      >
        <h2
          className={`text-center text-base leading-4.5 font-semibold ${
            error && !pending ? "text-jumpa-danger" : "text-jumpa-black"
          }`}
        >
          {title}
        </h2>

        <div className="mt-4">
          <PinDisplay
            length={length}
            value={pin.value}
            tone="sheet"
            error={error && !pending}
            autoFocus={!pending}
            onValueChange={set}
          />
        </div>

        <NumericKeypad
          onDigit={push}
          onBackspace={backspace}
          disabled={pending}
          className="mt-5"
        />
      </SheetPortal>
      {pending ? (
        <LoadingModal label={pendingLabel ?? t.processing} caption />
      ) : null}
    </>
  );
}
