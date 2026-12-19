"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { InfoNote } from "@/components/auth/info-note";
import { KEYPAD_PANEL, NumericKeypad } from "@/components/auth/numeric-keypad";
import { PinDisplay } from "@/components/auth/pin-display";
import { SuccessSheet } from "@/components/auth/success-sheet";
import { useKeypadKeys } from "@/hooks/use-keypad-keys";
import { usePinInput } from "@/hooks/use-pin-input";
import { emailOtp, signIn } from "@/lib/auth-client";
import {
  clearSignUpEmail,
  readSignUpEmail,
  clearSignUpReferral,
  SIGN_UP_FLOW,
} from "@/lib/sign-up";
import { normalizeEmail } from "@/lib/utils/email-policy";

const CODE_LENGTH = 6;
const RESEND_COOLDOWN_SEC = 60;

/** Whatever the provider throws, the screen says what to do about it — concise, no trailing period. */
function friendlyCodeError(raw: unknown) {
  const text = String(
    raw instanceof Error ? raw.message : (raw ?? ""),
  ).toLowerCase();
  if (/expired|no longer valid/.test(text))
    return "Code expired. Tap Resend code for a new one";
  if (/too many|attempt|rate limit|throttl/.test(text))
    return "Too many tries. Wait a moment, then request a new code";
  if (/invalid|incorrect|wrong|mismatch|not match/.test(text))
    return "Invalid code. Try again";
  if (/network|fetch|offline|connection/.test(text))
    return "No connection. Check your internet and try again";
  return "Invalid code. Try again";
}

/** Verification code entry. Checks existing wallet status to route to /home or setup flow. */
export function VerifyCodeForm({
  nextHref,
  email,
}: {
  nextHref: string;
  email?: string;
}) {
  const code = usePinInput(CODE_LENGTH);
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(false);
  const [targetActionHref, setTargetActionHref] = useState(
    nextHref || SIGN_UP_FLOW.phone,
  );
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  /** The address we're verifying is gone, so there is nothing to check against. */
  const [lostEmail, setLostEmail] = useState(false);
  const attemptedCodeRef = useRef<string | null>(null);

  useKeypadKeys({ ...code, enabled: !verifying && !verified });

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [resendCooldown]);

  useEffect(() => {
    if (code.value.length < CODE_LENGTH) {
      attemptedCodeRef.current = null;
      if (error) setError(null);
    }
  }, [code.value, error]);

  const handleVerify = useCallback(
    async (otpValue: string) => {
      const rawTarget = email || readSignUpEmail();
      if (!rawTarget) {
        setLostEmail(true);
        return;
      }
      const targetEmail = normalizeEmail(rawTarget);

      setVerifying(true);
      setError(null);
      setStatusNotice(null);

      try {
        const res = await signIn.emailOtp({
          email: targetEmail,
          otp: otpValue,
        });

        if (res.error) {
          console.warn("Verification failed:", res.error);
          setError(friendlyCodeError(res.error.message ?? res.error));
          setVerifying(false);
          return;
        }

        // The address and referral have done their job; don't leave them on the device.
        clearSignUpEmail();
        clearSignUpReferral();

        // Resolve user onboarding / destination route
        try {
          const res = await fetch("/api/v1/user/onboarding");
          if (res.ok) {
            const data = await res.json().catch(() => ({}));
            const next =
              data.data?.nextRoute || data.nextRoute || SIGN_UP_FLOW.phone;
            setTargetActionHref(next);
          } else {
            setTargetActionHref(SIGN_UP_FLOW.phone);
          }
        } catch {
          setTargetActionHref(nextHref || SIGN_UP_FLOW.phone);
        }

        if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        setVerifying(false);
        setVerified(true);
      } catch (err) {
        console.error("Err during verification:", err);
        setError(friendlyCodeError(err));
        setVerifying(false);
      }
    },
    [email, nextHref],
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

  /** Clipboard read is blocked in some browsers, so it falls back to the callout. */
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
    if (resending || resendCooldown > 0) return;
    const rawTarget = email || readSignUpEmail();
    if (!rawTarget) {
      setLostEmail(true);
      return;
    }
    const targetEmail = normalizeEmail(rawTarget);

    setResending(true);
    setError(null);
    setStatusNotice(null);
    attemptedCodeRef.current = null;

    try {
      const res = await emailOtp.sendVerificationOtp({
        email: targetEmail,
        type: "sign-in",
      });

      if (res.error) {
        setError(friendlyCodeError(res.error.message ?? res.error));
      } else {
        setStatusNotice("New verification code sent");
        setResendCooldown(RESEND_COOLDOWN_SEC);
      }
    } catch {
      setError("Could not resend code");
    } finally {
      setResending(false);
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
          disabled={verifying || verified}
          onValueChange={verified ? undefined : code.set}
          onPasteClick={verified ? undefined : handlePaste}
        />

        {lostEmail ? (
          <p role="alert" className="text-center text-xs font-medium text-jumpa-danger">
            We’ve lost track of which email to verify.{" "}
            <Link
              href={SIGN_UP_FLOW.email}
              className="font-semibold underline underline-offset-2"
            >
              Enter your email again
            </Link>
          </p>
        ) : error ? (
          <p role="alert" className="text-center text-xs font-medium text-jumpa-danger">
            {error}
          </p>
        ) : statusNotice ? (
          <p role="status" className="text-center text-xs font-medium text-[#15803d]">
            {statusNotice}
          </p>
        ) : null}

        {verifying && (
          <p className="text-center text-xs text-jumpa-grey-500 animate-pulse">
            Verifying code...
          </p>
        )}

        <div className="flex justify-center pt-1">
          <InfoNote>
            Didn’t get a code?{" "}
            <button
              type="button"
              onClick={handleResend}
              disabled={resending || resendCooldown > 0}
              className="cursor-pointer font-semibold text-jumpa-primary-600 disabled:opacity-50"
            >
              {resending
                ? "Sending..."
                : resendCooldown > 0
                  ? `Resend in ${resendCooldown}s`
                  : "Resend code"}
            </button>
          </InfoNote>
        </div>
      </div>

      <NumericKeypad
        onDigit={code.push}
        onBackspace={code.backspace}
        disabled={verifying || verified}
        className={KEYPAD_PANEL}
      />

      {verified ? (
        <SuccessSheet
          title="Email verified"
          description="Your email has been confirmed. You’re all set to continue"
          actionHref={targetActionHref}
          actionLabel="Continue"
        />
      ) : null}
    </>
  );
}
