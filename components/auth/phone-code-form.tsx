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
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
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
      if (error) setError(null);
    }
  }, [code.value, error]);

  const handleVerify = useCallback(
    async (otpValue: string) => {
      const targetPhone = phone || readSignUpValue(SIGN_UP_KEYS.phone);
      const challengeId = readSignUpValue(SIGN_UP_KEYS.phoneChallengeId);

      if (!targetPhone) {
        setError("Phone number not found. Go back and enter your number");
        return;
      }

      if (!challengeId) {
        setError("Verification session expired. Request a new code");
        return;
      }

      setVerifying(true);
      setError(null);
      setStatusNotice(null);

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
          setError(
            (data.error || "Invalid code. Try again").replace(/\.+$/, ""),
          );
          setVerifying(false);
          return;
        }

        const fromParam =
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search).get("from")
            : null;
        if (fromParam === "profile") {
          setResolvedHref("/profile");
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
        setError(
          (err?.message || "Verification failed. Try again").replace(/\.+$/, ""),
        );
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
        setError("No code found on clipboard");
        return;
      }
      setError(null);
      setStatusNotice(null);
      code.set(digits);
    } catch {
      setError("Long-press the code box and choose Paste");
    }
  };

  const handleResend = async () => {
    const targetPhone = phone || readSignUpValue(SIGN_UP_KEYS.phone);
    if (!targetPhone || resending || resendWait > 0) return;

    setResending(true);
    setError(null);
    setStatusNotice(null);
    attemptedCodeRef.current = null;

    try {
      const res = await fetch("/api/auth/verify-phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send", phone: targetPhone }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.success) {
        setError((data.error || "Could not resend code").replace(/\.+$/, ""));
      } else {
        const challengeId = data.data?.challengeId || data.challengeId;
        if (challengeId) {
          recordPhoneCodeSent(targetPhone, challengeId);
          setResendWait(phoneResendWait());
        }
        setStatusNotice("New verification code sent");
      }
    } catch {
      setError("Could not resend code. Try again later");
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
        setError((data.error || "Could not skip verification").replace(/\.+$/, ""));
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
      setError((err?.message || "Failed to skip verification").replace(/\.+$/, ""));
      setSkipping(false);
    }
  };

  return (
    <>
      <div className="mt-7 flex flex-1 flex-col gap-4">
        <PinDisplay
          length={CODE_LENGTH}
          value={code.value}
          reveal
          error={Boolean(error)}
          autoFocus={!verified}
          disabled={verifying || verified || skipping}
          onValueChange={verified ? undefined : code.set}
          onPasteClick={verified ? undefined : handlePaste}
        />

        {error ? (
          <p role="alert" className="text-center text-xs font-medium text-jumpa-danger">
            {error}
          </p>
        ) : statusNotice ? (
          <p role="status" className="text-center text-xs font-medium text-[#15803d]">
            {statusNotice}
          </p>
        ) : null}

        {verifying ? (
          <p className="animate-pulse text-center text-xs text-jumpa-grey-500">
            Verifying code...
          </p>
        ) : null}

        <div className="flex flex-col items-center gap-3 pt-1">
          <InfoNote>
            Didn’t get a code?{" "}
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
                  : "Resend code"}
            </button>
          </InfoNote>

          <button
            type="button"
            onClick={handleSkip}
            disabled={resending || verifying || skipping}
            className="cursor-pointer text-xs font-medium text-jumpa-grey-500 transition-colors hover:text-jumpa-neutral-900 disabled:opacity-50"
          >
            {skipping ? "Skipping..." : "Skip for now"}
          </button>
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
          title="Phone verified"
          description="Your phone number has been verified. You’re all set to continue"
          actionHref={resolvedHref}
          actionLabel="Continue"
        />
      ) : null}
    </>
  );
}
