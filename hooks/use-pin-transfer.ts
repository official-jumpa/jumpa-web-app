"use client";

import { useState } from "react";
import { invalidateClientBalances } from "@/lib/client-events";
import type { FriendlyError } from "@/lib/errors";

/** How one attempt at a transfer ended. */
export type TransferOutcome<R> =
  | { kind: "sent"; result: R }
  | { kind: "wrong-pin" }
  | { kind: "failed"; failure: FriendlyError };

/** Runs a transfer the PIN authorises and holds what came of it. */
export function usePinTransfer<R>(
  send: (pin: string) => Promise<TransferOutcome<R>>,
) {
  const [pending, setPending] = useState(false);
  const [pinError, setPinError] = useState(false);
  const [failure, setFailure] = useState<FriendlyError>();
  const [result, setResult] = useState<R>();

  const submit = async (pin: string) => {
    setPending(true);
    setPinError(false);
    const outcome = await send(pin);
    setPending(false);

    if (outcome.kind === "wrong-pin") return setPinError(true);
    if (outcome.kind === "failed") return setFailure(outcome.failure);
    setResult(outcome.result);
    invalidateClientBalances();
  };

  return {
    pending,
    pinError,
    clearPinError: () => setPinError(false),
    failure,
    clearFailure: () => setFailure(undefined),
    result,
    submit,
  };
}

/** The part the send sheet drives; what a sent transfer returns stays with its flow. */
export type PinTransfer = Omit<
  ReturnType<typeof usePinTransfer<unknown>>,
  "result"
>;
