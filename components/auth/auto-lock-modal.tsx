"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuthContext } from "@/components/auth/AuthGuard";
import { KEYPAD_PANEL, NumericKeypad } from "@/components/auth/numeric-keypad";
import { PinDisplay } from "@/components/auth/pin-display";
import { useKeypadKeys } from "@/hooks/use-keypad-keys";
import { usePinInput } from "@/hooks/use-pin-input";
import { authClient } from "@/lib/auth-client";

const PASSWORD_LENGTH = 6;

interface AutoLockModalProps {
  onUnlock: (password: string) => Promise<{ success: boolean; error?: string }>;
}

export function AutoLockModal({ onUnlock }: AutoLockModalProps) {
  const auth = useAuthContext();
  const user = auth?.user;

  const code = usePinInput(PASSWORD_LENGTH);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attemptedRef = useRef<string | null>(null);

  const handleDigit = useCallback(
    (digit: string) => {
      if (error) setError(null);
      attemptedRef.current = null;
      code.push(digit);
    },
    [code, error],
  );

  const handleBackspace = useCallback(() => {
    if (error) setError(null);
    attemptedRef.current = null;
    code.backspace();
  }, [code, error]);

  const handleSet = useCallback(
    (next: string) => {
      if (error) setError(null);
      attemptedRef.current = null;
      code.set(next);
    },
    [code, error],
  );

  useKeypadKeys({
    push: handleDigit,
    backspace: handleBackspace,
    set: handleSet,
    enabled: !submitting,
  });

  const handleVerify = useCallback(
    async (passwordValue: string) => {
      if (submitting) return;
      setSubmitting(true);
      setError(null);

      const result = await onUnlock(passwordValue);

      if (!result.success) {
        setError(result.error || "Incorrect password");
        setSubmitting(false);
        code.clear();
        attemptedRef.current = null;
        return;
      }

      setSubmitting(false);
    },
    [onUnlock, submitting, code],
  );

  useEffect(() => {
    if (
      code.complete &&
      !submitting &&
      attemptedRef.current !== code.value
    ) {
      attemptedRef.current = code.value;
      handleVerify(code.value);
    }
  }, [code.complete, code.value, submitting, handleVerify]);

  const handleSignOut = async () => {
    try {
      if (typeof window !== "undefined") {
        document.cookie = "jumpa_unlocked=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT;";
      }
      await fetch("/api/auth/lock", { method: "DELETE" }).catch(() => {});
      await authClient.signOut();
      window.location.href = "/sign-in";
    } catch {
      window.location.href = "/sign-in";
    }
  };

  const displayName =
    user?.nickname || user?.name || (user?.email ? user.email.split("@")[0] : "there");

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Screen Lock"
      className="fixed inset-0 z-[9999] flex justify-center bg-jumpa-white animate-in fade-in duration-200"
    >
      <div className="flex h-full w-full max-w-app flex-col px-5.5 pt-[calc(env(safe-area-inset-top)+44px)] pb-[calc(env(safe-area-inset-bottom)+24px)]">
        {/* Spare height goes above the logo first, up to 88px; the rest goes above the keypad */}
        <div className="max-h-22 grow" />

        {/* Top Header */}
        <div className="flex flex-col items-center">
          <div className="mb-7 flex items-center justify-center">
            <Image
              src="/logo/wordmark/purple.png"
              alt="Jumpa"
              width={106}
              height={22}
              priority
              className="h-6 w-auto"
            />
          </div>

          <div className="text-center">
            <h2 className="text-[22px] leading-7 font-bold tracking-[-0.02em] text-jumpa-neutral-900">
              Welcome back, {displayName}
            </h2>
            <p className="mt-1.5 text-sm leading-5 text-jumpa-grey-500">
              Enter your 6-digit login password to unlock
            </p>
          </div>
        </div>

        {/* PIN Input & Actions — grouped directly under the heading */}
        <div className="mt-8 flex w-full flex-col gap-3">
          <PinDisplay
            length={PASSWORD_LENGTH}
            value={code.value}
            error={Boolean(error)}
            autoFocus
            onValueChange={handleSet}
          />

          <div className="flex w-full items-center justify-between px-1">
            <Link
              href="/forgot-password"
              className="cursor-pointer py-1 text-[13px] font-semibold text-jumpa-primary-600 transition-colors hover:text-jumpa-primary-700"
            >
              Forgot password?
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="cursor-pointer py-1 text-[13px] font-medium text-jumpa-grey-500 transition-colors hover:text-jumpa-danger"
            >
              Sign out
            </button>
          </div>

          {/* Fixed-height status slot prevents vertical layout shift */}
          <div className="flex min-h-5 items-center justify-center">
            {error ? (
              <p
                role="alert"
                className="text-center text-xs font-medium text-jumpa-danger"
              >
                {error.replace(/\.+$/, "")}
              </p>
            ) : submitting ? (
              <p className="animate-pulse text-center text-xs text-jumpa-grey-500">
                Unlocking...
              </p>
            ) : null}
          </div>
        </div>

        {/* Bottom Numeric Keypad */}
        <div className="mt-auto pt-3">
          <NumericKeypad
            onDigit={handleDigit}
            onBackspace={handleBackspace}
            disabled={submitting}
            className={KEYPAD_PANEL}
          />
        </div>
      </div>
    </div>
  );
}
