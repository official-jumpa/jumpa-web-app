"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { KEYPAD_PANEL, NumericKeypad } from "@/components/auth/numeric-keypad";
import { PinDisplay } from "@/components/auth/pin-display";
import { PIN_NOTES, PinNote } from "@/components/auth/pin-note";
import { LoadingModal } from "@/components/ui/loading-modal";
import { useKeypadKeys } from "@/hooks/use-keypad-keys";
import { usePinInput } from "@/hooks/use-pin-input";

const PIN_LENGTH = 4;

export function ConfirmPinForm({
  nextHref = "/sign-up/done",
}: {
  nextHref?: string;
}) {
  const pin = usePinInput(PIN_LENGTH);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<
    "idle" | "submitting" | "success" | "error"
  >("idle");

  useKeypadKeys({ ...pin, enabled: status === "idle" });

  useEffect(() => {
    if (pin.complete && status === "idle") {
      handleConfirmPin(pin.value);
    }
  }, [pin.complete, status, pin.value]);

  const handleConfirmPin = async (confirmValue: string) => {
    const initialPin =
      typeof window !== "undefined" ? sessionStorage.getItem("setupPin") : null;

    if (initialPin && initialPin !== confirmValue) {
      setError("PINs don’t match. Try again");
      pin.clear();
      return;
    }

    setStatus("submitting");
    setError(null);

    try {
      const res = await fetch("/api/v1/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pin: confirmValue,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(
          (data.error || "Wallet setup failed. Try again").replace(/\.+$/, ""),
        );
        setStatus("error");
        pin.clear();
        setTimeout(() => setStatus("idle"), 1000);
        return;
      }

      if (typeof window !== "undefined") {
        const address = data.data?.address || data.address;
        if (address) {
          sessionStorage.setItem("userWalletAddress", address);
        }
        sessionStorage.removeItem("setupPin");
      }

      setStatus("success");
      router.replace(nextHref);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Wallet setup failed";
      setError(msg.replace(/\.+$/, ""));
      setStatus("error");
      pin.clear();
      setTimeout(() => setStatus("idle"), 1000);
    }
  };

  // Held through the redirect, so nothing is tappable before the next screen.
  const creating = status === "submitting" || status === "success";

  return (
    <>
      <div className="mt-7 flex flex-1 flex-col gap-5">
        <PinDisplay
          length={PIN_LENGTH}
          value={pin.value}
          error={Boolean(error)}
          autoFocus
          onValueChange={(next) => {
            if (error) setError(null);
            pin.set(next);
          }}
        />

        {error && (
          <p role="alert" className="text-center text-xs font-medium text-jumpa-danger">
            {error}
          </p>
        )}

        <PinNote note={PIN_NOTES.confirm} />
      </div>

      <NumericKeypad
        onDigit={(digit) => {
          if (error) setError(null);
          pin.push(digit);
        }}
        onBackspace={pin.backspace}
        disabled={status !== "idle"}
        className={KEYPAD_PANEL}
      />

      {creating ? (
        <LoadingModal label="Creating your secure wallet" caption />
      ) : null}
    </>
  );
}
