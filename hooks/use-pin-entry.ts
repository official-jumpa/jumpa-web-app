"use client";

import { useEffect, useRef } from "react";
import { usePinInput } from "@/hooks/use-pin-input";

export type PinEntryOptions = {
  /** Digits are dropped whenever this turns off. */
  active: boolean;
  /** The last PIN was refused; typing again clears it through `onRetry`. */
  error: boolean;
  onRetry: () => void;
  /** Fires once, on the last digit. */
  onComplete: (pin: string) => void;
};

/** The four PIN digits that authorise a transfer, sent off as the last one lands. */
export function usePinEntry({
  active,
  error,
  onRetry,
  onComplete,
}: PinEntryOptions) {
  const { value, complete, push, backspace, clear, set } = usePinInput(4);
  const submitted = useRef<string | null>(null);
  const rejected = useRef(false);

  useEffect(() => {
    if (!active || !complete || submitted.current === value) return;
    submitted.current = value;
    onComplete(value);
  }, [active, complete, value, onComplete]);

  useEffect(() => {
    if (active && !error) return;
    rejected.current = active && error;
    submitted.current = null;
    clear();
  }, [active, error, clear]);

  /** Typing after a refusal starts over. */
  const restart = () => {
    if (!rejected.current) return false;
    rejected.current = false;
    onRetry();
    return true;
  };

  return {
    length: value.length,
    push: (digit: string) => {
      restart();
      push(digit);
    },
    backspace: () => {
      if (!restart()) backspace();
    },
    set: (text: string) => {
      restart();
      set(text);
    },
  };
}
