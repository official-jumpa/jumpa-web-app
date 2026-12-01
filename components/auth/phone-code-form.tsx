"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { InfoNote } from "@/components/auth/info-note";
import { KEYPAD_PANEL, NumericKeypad } from "@/components/auth/numeric-keypad";
import { PinDisplay } from "@/components/auth/pin-display";
import { SuccessSheet } from "@/components/auth/success-sheet";
import { useKeypadKeys } from "@/hooks/use-keypad-keys";
import { usePinInput } from "@/hooks/use-pin-input";
import {
  clearPhoneCode,
  phoneResendWait,
  readSignUpValue,
  recordPhoneCodeSent,
  SIGN_UP_FLOW,
  SIGN_UP_KEYS,
} from "@/lib/sign-up";

const CODE_LENGTH = 6;

/** 45 → "0:45". */
function formatWait(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Phone code entry. Verifies OTP against Myaza Trust via /api/auth/verify-phone. */
export function PhoneCodeForm({
  nextHref,
  phone,
}: {
  nextHref: string;
  phone?: string;
}) {
  const router = useRouter();
  const code = usePinInput(CODE_LENGTH);
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendWait, setResendWait] = useState(0);
  const [skipping, setSkipping] = useState(false);
  const [resolvedHref, setResolvedHref] = useState<string>(nextHref);
  const [error, setError] = useState<string | null>(null);
  const attemptedCodeRef = useRef<string | null>(null);

  useKeypadKeys({ ...code, enabled: !verifying && !verified && !skipping });

  // Counts from the stored send time, so a reload or a trip back to the number screen keeps the wait.
  useEffect(() => {
    const tick = () => setResendWait(phoneResendWait());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (code.value.length < CODE_LENGTH) {
      attemptedCodeRef.current = null;
      if (error && !error.includes("sent")) setError(null);
    }
  }, [code.value, error]);

  const handleVerify = useCallback(
    async (otpValue: string) => {
      const targetPhone = phone || readSignUpValue(SIGN_UP_KEYS.phone);
      const challengeId = readSignUpValue(SIGN_UP_KEYS.phoneChallengeId);

      if (!targetPhone) {
        setError("Phone number not found. Please go back and enter your number.");
        return;
      }

      if (!challengeId) {
        setError("Verification session expired. Please request a new code.");
        return;
      }

      setVerifying(true);
      setError(null);

      try {
        const res = await fetch("/api/auth/verify-phone", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "verify",
            phone: targetPhone,
            code: otpValue,
            challengeId,
          }),
        });

        const data = await res.json().catch(() => ({}));
        const isVerified = Boolean(data.data?.verified ?? data.verified);

        if (!res.ok || !isVerified) {
          console.warn("[PhoneCodeForm] Verification failed:", data);
          setError(data.error || "Invalid verification code");
          setVerifying(false);
          return;
        }

        const fromParam =
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search).get("from")
            : null;
        if (fromParam === "referrals") {
          setResolvedHref("/referrals");
        } else if (fromParam === "bank") {
          setResolvedHref("/ngn-account");
        } else {
          try {
            const setupRes = await fetch("/api/v1/user/onboarding");
            if (setupRes.ok) {
              const setupData = await setupRes.json().catch(() => ({}));
              const next = setupData.data?.nextRoute || setupData.nextRoute;
              if (next) {
                setResolvedHref(next);
              }
            }
          } catch (e) {
            console.warn("[PhoneCodeForm] Could not fetch nextRoute:", e);
          }
        }

        clearPhoneCode();
        if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        setVerifying(false);
        setVerified(true);
      } catch (err: any) {
        console.error("[PhoneCodeForm] Verification error:", err);
        setError(err?.message || "Verification failed. Please try again.");
        setVerifying(false);
      }
    },
    [phone],
  );

  useEffect(() => {
    if (
      code.complete &&
      !verifying &&
      !verified &&
      attemptedCodeRef.current !== code.value
    ) {
      attemptedCodeRef.current = code.value;
      handleVerify(code.value);
    }
  }, [code.complete, code.value, verifying, verified, handleVerify]);

  /** Clipboard reads are blocked in some browsers; fall back to the callout. */
  const handlePaste = async () => {
    try {
      const digits = (await navigator.clipboard.readText())
        .replace(/\D/g, "")
        .slice(0, CODE_LENGTH);
      if (!digits) {
        setError("No code found on the clipboard.");
        return;
      }
      setError(null);
      code.set(digits);
    } catch {
      setError("Long-press the code box and choose Paste.");
    }
  };

  const handleResend = async () => {
    const targetPhone = phone || readSignUpValue(SIGN_UP_KEYS.phone);
    if (!targetPhone || resending || resendWait > 0) return;

    setResending(true);
    setError(null);
    attemptedCodeRef.current = null;

    try {
      const res = await fetch("/api/auth/verify-phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send", phone: targetPhone }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.success) {
        setError(data.error || "Could not resend code");
      } else {
        const challengeId = data.data?.challengeId || data.challengeId;
        if (challengeId) {
          recordPhoneCodeSent(targetPhone, challengeId);
          setResendWait(phoneResendWait());
        }
        setError("New verification code sent!");
      }
    } catch {
      setError("Could not resend code. Please try again later.");
    } finally {
      setResending(false);
    }
  };

  const handleSkip = async () => {
    const targetPhone = phone || readSignUpValue(SIGN_UP_KEYS.phone);
    if (skipping || verifying) return;

    setSkipping(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/verify-phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "skip", phone: targetPhone || undefined }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setError(data.error || "Could not skip verification");
        setSkipping(false);
        return;
      }

      try {
        const setupRes = await fetch("/api/v1/user/onboarding");
        if (setupRes.ok) {
          const setupData = await setupRes.json().catch(() => ({}));
          const next =
            setupData.data?.nextRoute ||
            setupData.nextRoute ||
            SIGN_UP_FLOW.password;
          router.push(next);
          return;
        }
      } catch {}

      router.push(resolvedHref || SIGN_UP_FLOW.password);
    } catch (err: any) {
      setError(err?.message || "Failed to skip verification");
      setSkipping(false);
    }
  };

  return (
    <>
      <div className="mt-8 flex flex-1 flex-col gap-6">
        <PinDisplay
          length={CODE_LENGTH}
          value={code.value}
          label="Enter Code"
          reveal
          autoFocus={!verified}
          disabled={verifying || verified || skipping}
          onValueChange={verified ? undefined : code.set}
        />

        <button
          type="button"
          onClick={handlePaste}
          className="tap -mt-3 self-center text-xs font-semibold text-jumpa-primary-600 active:scale-95"
        >
          Paste code
        </button>

        {error ? (
          <p
            className={`text-center text-xs ${
              error.includes("sent")
                ? "text-jumpa-primary-600"
                : "text-jumpa-danger"
            }`}
          >
            {error}
          </p>
        ) : null}

        {verifying ? (
          <p className="animate-pulse text-center text-xs text-jumpa-neutral-500">
            Verifying code...
          </p>
        ) : null}

        <div className="flex flex-col gap-2">
          <InfoNote>
            Didn't get Code?{" "}
            <button
              type="button"
              onClick={handleResend}
              disabled={resending || verifying || skipping || resendWait > 0}
              className="cursor-pointer font-semibold text-jumpa-primary-600 disabled:opacity-50"
            >
              {resending
                ? "Sending..."
                : resendWait > 0
                  ? `Resend in ${formatWait(resendWait)}`
                  : "Resend Code"}
            </button>
          </InfoNote>

          <div className="flex items-center justify-between text-xs px-1 text-jumpa-neutral-500">
            <span>Didn't receive SMS?</span>
            <button
              type="button"
              onClick={handleSkip}
              disabled={resending || verifying || skipping}
              className="cursor-pointer font-semibold text-jumpa-primary-600 hover:underline disabled:opacity-50"
            >
              {skipping ? "Skipping..." : "Skip verification"}
            </button>
          </div>
        </div>
      </div>

      <NumericKeypad
        onDigit={code.push}
        onBackspace={code.backspace}
        disabled={verifying || verified || skipping}
        className={KEYPAD_PANEL}
      />

      {verified ? (
        <SuccessSheet
          title="Verification successful"
          description="Your mobile number has been verified successfully. You can now continue."
          actionHref={resolvedHref}
          actionLabel="Continue"
        />
      ) : null}
    </>
  );
}
