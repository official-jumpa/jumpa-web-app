"use client";

import { useState } from "react";
import type { AmountLimits } from "@/lib/send-quote";
import { sanitiseAmount } from "@/lib/transfer";

/** Beyond this a figure stops being exact, and no longer fits the sheet. */
const MAX_DIGITS = 15;

/** Typing rules for the amount, and what has to be true before Continue. */
export function useAmountEntry({
  value,
  limits,
  onChange,
  onContinue,
}: {
  value: string;
  limits: AmountLimits;
  onChange: (value: string) => void;
  onContinue: () => void;
}) {
  const { decimals, max, available, lowBalanceError, blocked, onBlocked } =
    limits;
  const [error, setError] = useState<string>();
  // Shows `blocked` live, so the message clears itself once the flow is ready.
  const [heldBack, setHeldBack] = useState(false);

  const low = max !== undefined && Number(value) > max;

  const change = (next: string) => {
    if (next.replace(".", "").length > MAX_DIGITS) return;
    setError(undefined);
    setHeldBack(false);
    onChange(next);
  };

  const push = (key: string) => {
    if (key === ".") {
      if (decimals > 0 && !value.includes("."))
        change(value ? `${value}.` : "0.");
      return;
    }
    change(sanitiseAmount(value === "0" ? key : value + key, decimals));
  };

  const submit = () => {
    if (!Number(value)) return setError("Enter an amount greater than 0");
    if (low) {
      return setError(
        lowBalanceError ??
          `Insufficient balance. You have ${available} available`,
      );
    }
    if (blocked) {
      setHeldBack(true);
      onBlocked?.();
      return;
    }
    onContinue();
  };

  // Written out in full first: a tiny balance would otherwise read "1e-7".
  const fillMax = () => {
    if (max === undefined) return;
    const full = sanitiseAmount(max.toFixed(10), decimals);
    change(full.includes(".") ? full.replace(/\.?0+$/, "") : full);
  };

  return {
    low,
    message: error ?? (heldBack ? blocked : undefined),
    push,
    backspace: () => change(value.slice(0, -1)),
    set: (text: string) => change(sanitiseAmount(text, decimals)),
    fillMax,
    submit,
  };
}
