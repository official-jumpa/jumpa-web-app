"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { AuthHeading, AuthScreen } from "@/components/auth/auth-screen";
import { InfoNote } from "@/components/auth/info-note";
import { PinDisplay } from "@/components/auth/pin-display";
import { KEYPAD_PANEL, NumericKeypad } from "@/components/auth/numeric-keypad";
import { SuccessSheet } from "@/components/auth/success-sheet";
import { BackButton } from "@/components/ui/back-link";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/text-field";
import { LockIcon } from "@/components/ui/icons/lock";
import { MailIcon } from "@/components/ui/icons/mail";
import { usePinInput } from "@/hooks/use-pin-input";
import { useKeypadKeys } from "@/hooks/use-keypad-keys";
import { emailOtp } from "@/lib/auth-client";
import { normalizeEmail } from "@/lib/utils/email-policy";
import { isWeakPassword } from "@/lib/validations/user.validation";

type Step = "email" | "code" | "new-password" | "confirm-password" | "done";

const RESEND_COOLDOWN = 60;

function formatCountdown(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

interface ForgotPasswordViewProps {
  initialEmail?: string;
  isEmailLocked?: boolean;
}

export function ForgotPasswordView({
  initialEmail = "",
  isEmailLocked = false,
}: ForgotPasswordViewProps) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState(initialEmail);
  const [savedOtp, setSavedOtp] = useState("");
  const [savedNewPassword, setSavedNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [sendingCode, setSendingCode] = useState(false);
  const [checkingCode, setCheckingCode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [countdown, setCountdown] = useState(RESEND_COOLDOWN);

  // Pin inputs
  const codePin = usePinInput(6);
  const newPasswordPin = usePinInput(6);
  const confirmPasswordPin = usePinInput(6);

  // Connect physical keyboard when relevant step is active
  useKeypadKeys({
    ...codePin,
    enabled: step === "code" && !checkingCode,
  });
  useKeypadKeys({
    ...newPasswordPin,
    enabled: step === "new-password",
  });
  useKeypadKeys({
    ...confirmPasswordPin,
    enabled: step === "confirm-password" && !submitting,
  });

  // Countdown timer for OTP resending
  useEffect(() => {
    if (step !== "code" || countdown <= 0) return;
    const interval = setInterval(() => {
      setCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [step, countdown]);

  const clearError = useCallback(() => {
    setError(null);
    setStatusNotice(null);
  }, []);

  // STEP 1: SEND OTP
  const handleSendOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setError("Enter a valid email address");
      return;
    }

    clearError();
    setSendingCode(true);

    try {
      const res = await emailOtp.sendVerificationOtp({
        email: cleanEmail,
        type: "email-verification",
      });

      if (res.error) {
        setError(
          (res.error.message || "Failed to send verification code").replace(
            /\.+$/,
            "",
          ),
        );
        return;
      }

      setCountdown(RESEND_COOLDOWN);
      codePin.clear();
      setStep("code");
    } catch (err: any) {
      setError(
        (err?.message || "Failed to send verification code").replace(
          /\.+$/,
          "",
        ),
      );
    } finally {
      setSendingCode(false);
    }
  };

  // STEP 2: RESEND OTP
  const handleResendOtp = async () => {
    if (countdown > 0 || sendingCode) return;
    const cleanEmail = normalizeEmail(email);
    clearError();
    setSendingCode(true);

    try {
      const res = await emailOtp.sendVerificationOtp({
        email: cleanEmail,
        type: "email-verification",
      });

      if (res.error) {
        setError((res.error.message || "Failed to resend code").replace(/\.+$/, ""));
        return;
      }

      setCountdown(RESEND_COOLDOWN);
      codePin.clear();
      setStatusNotice("New verification code sent");
    } catch {
      setError("Could not resend code. Try again");
    } finally {
      setSendingCode(false);
    }
  };

  const handlePasteOtp = async () => {
    try {
      const digits = (await navigator.clipboard.readText())
        .replace(/\D/g, "")
        .slice(0, 6);
      if (!digits) {
        setError("No code found on clipboard");
        return;
      }
      clearError();
      codePin.set(digits);
    } catch {
      setError("Long-press the code box and choose Paste");
    }
  };

  // Refs to prevent infinite effect triggers when PIN is complete
  const attemptedOtpRef = useRef<string | null>(null);
  const attemptedNewPwdRef = useRef<string | null>(null);
  const attemptedConfirmPwdRef = useRef<string | null>(null);

  useEffect(() => {
    if (codePin.value.length < 6) {
      attemptedOtpRef.current = null;
    }
  }, [codePin.value]);

  useEffect(() => {
    if (newPasswordPin.value.length < 6) {
      attemptedNewPwdRef.current = null;
    }
  }, [newPasswordPin.value]);

  useEffect(() => {
    if (confirmPasswordPin.value.length < 6) {
      attemptedConfirmPwdRef.current = null;
    }
  }, [confirmPasswordPin.value]);

  // STEP 2: VERIFY OTP
  const handleVerifyOtp = useCallback(
    async (otpVal: string) => {
      clearError();
      setCheckingCode(true);

      try {
        const cleanEmail = normalizeEmail(email);
        const res = await fetch("/api/auth/email-otp/check-verification-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: cleanEmail,
            type: "email-verification",
            otp: otpVal,
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          codePin.clear();
          attemptedOtpRef.current = null;
          setError(
            (data.error || data.message || "Invalid code. Try again").replace(
              /\.+$/,
              "",
            ),
          );
          return;
        }

        setSavedOtp(otpVal);
        newPasswordPin.clear();
        attemptedNewPwdRef.current = null;
        setStep("new-password");
      } catch (err: any) {
        codePin.clear();
        attemptedOtpRef.current = null;
        setError(
          (err?.message || "Failed to verify code. Try again").replace(
            /\.+$/,
            "",
          ),
        );
      } finally {
        setCheckingCode(false);
      }
    },
    [clearError, email, codePin, newPasswordPin],
  );

  // Auto-verify OTP on 6th digit
  useEffect(() => {
    if (
      step === "code" &&
      codePin.complete &&
      !checkingCode &&
      attemptedOtpRef.current !== codePin.value
    ) {
      attemptedOtpRef.current = codePin.value;
      void handleVerifyOtp(codePin.value);
    }
  }, [step, codePin.complete, codePin.value, checkingCode, handleVerifyOtp]);

  // STEP 3: SUBMIT NEW PASSWORD
  const handleNewPasswordSubmit = useCallback(
    (pwd: string) => {
      clearError();
      if (isWeakPassword(pwd)) {
        newPasswordPin.clear();
        attemptedNewPwdRef.current = null;
        setError("Avoid repeated or sequential digits");
        return;
      }

      setSavedNewPassword(pwd);
      confirmPasswordPin.clear();
      attemptedConfirmPwdRef.current = null;
      setStep("confirm-password");
    },
    [clearError, newPasswordPin, confirmPasswordPin],
  );

  useEffect(() => {
    if (
      step === "new-password" &&
      newPasswordPin.complete &&
      attemptedNewPwdRef.current !== newPasswordPin.value
    ) {
      attemptedNewPwdRef.current = newPasswordPin.value;
      handleNewPasswordSubmit(newPasswordPin.value);
    }
  }, [step, newPasswordPin.complete, newPasswordPin.value, handleNewPasswordSubmit]);

  // STEP 4: CONFIRM & COMPLETE RESET
  const handleConfirmPasswordSubmit = useCallback(
    async (confirmedPwd: string) => {
      if (confirmedPwd !== savedNewPassword) {
        confirmPasswordPin.clear();
        attemptedConfirmPwdRef.current = null;
        setError("Passwords don’t match. Try again");
        return;
      }

      clearError();
      setSubmitting(true);

      try {
        const res = await fetch("/api/v1/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: normalizeEmail(email),
            otp: savedOtp,
            newPassword: confirmedPwd,
          }),
        });

        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          if (data.error && /code|otp|expired/i.test(data.error)) {
            codePin.clear();
            attemptedOtpRef.current = null;
            setStep("code");
          } else {
            confirmPasswordPin.clear();
            attemptedConfirmPwdRef.current = null;
          }
          setError(
            (data.error || "Failed to reset password. Try again").replace(
              /\.+$/,
              "",
            ),
          );
          return;
        }

        setStep("done");
      } catch {
        confirmPasswordPin.clear();
        attemptedConfirmPwdRef.current = null;
        setError("Failed to connect to the server. Try again");
      } finally {
        setSubmitting(false);
      }
    },
    [clearError, savedNewPassword, email, savedOtp, codePin, confirmPasswordPin],
  );

  useEffect(() => {
    if (
      step === "confirm-password" &&
      confirmPasswordPin.complete &&
      !submitting &&
      attemptedConfirmPwdRef.current !== confirmPasswordPin.value
    ) {
      attemptedConfirmPwdRef.current = confirmPasswordPin.value;
      void handleConfirmPasswordSubmit(confirmPasswordPin.value);
    }
  }, [step, confirmPasswordPin.complete, confirmPasswordPin.value, submitting, handleConfirmPasswordSubmit]);

  // Back button handler
  const handleBack = () => {
    clearError();
    if (step === "email") {
      router.push("/home");
    } else if (step === "code") {
      setStep("email");
    } else if (step === "new-password") {
      codePin.clear();
      setStep("code");
    } else if (step === "confirm-password") {
      newPasswordPin.clear();
      setStep("new-password");
    }
  };

  return (
    <AuthScreen
      header={
        <header className="flex h-11 items-center justify-between">
          <BackButton onClick={handleBack} />
          <Image
            src="/logo/wordmark/purple.png"
            alt="Jumpa"
            width={96}
            height={20}
            priority
            className="h-5 w-24"
          />
        </header>
      }
      className="[--auth-gap:22px] [--auth-pb:28px]"
    >
      {/* STEP 1: EMAIL ENTRY */}
      {step === "email" && (
        <div className="flex flex-col gap-6">
          <AuthHeading title="Reset login password">
            {isEmailLocked
              ? "We’ll send a 6-digit verification code to your registered email to reset your password"
              : "Enter your registered email and we’ll send a 6-digit verification code"}
          </AuthHeading>

          <form onSubmit={handleSendOtp} noValidate className="flex flex-col gap-5">
            <div className="flex flex-col gap-1.5">
              <TextField
                label="Registered email"
                type="email"
                inputMode="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="you@example.com"
                value={email}
                readOnly={isEmailLocked}
                tabIndex={isEmailLocked ? -1 : undefined}
                aria-readonly={isEmailLocked}
                error={Boolean(error)}
                className={isEmailLocked ? "select-none opacity-90" : undefined}
                onChange={(e) => {
                  if (isEmailLocked) return;
                  clearError();
                  setEmail(e.target.value);
                }}
                icon={<MailIcon />}
                trailing={
                  isEmailLocked ? (
                    <span className="flex items-center gap-1 text-[11px] font-medium text-jumpa-neutral-400">
                      <LockIcon className="size-3.5" />
                      <span>Locked</span>
                    </span>
                  ) : null
                }
                autoFocus={!isEmailLocked}
              />

              {error && (
                <p role="alert" className="pl-1 text-xs leading-4 font-medium text-jumpa-danger">
                  {error}
                </p>
              )}
            </div>

            <Button
              type="submit"
              variant="gradient"
              disabled={sendingCode || !email.trim()}
              className="h-12.5 w-full cursor-pointer text-[15px] disabled:opacity-50"
            >
              {sendingCode ? "Sending code..." : "Send verification code"}
            </Button>
          </form>
        </div>
      )}

      {/* STEP 2: OTP VERIFICATION */}
      {step === "code" && (
        <div className="flex flex-1 flex-col justify-between gap-4">
          <div className="flex flex-col gap-6">
            <AuthHeading title="Check your email">
              We sent a 6-digit code to{" "}
              <span className="font-semibold text-jumpa-neutral-900">{email}</span>
            </AuthHeading>

            <div className="flex flex-col gap-4">
              <PinDisplay
                length={6}
                value={codePin.value}
                reveal
                error={Boolean(error)}
                autoFocus
                disabled={checkingCode}
                onValueChange={(val) => {
                  clearError();
                  codePin.set(val);
                }}
                onPasteClick={checkingCode ? undefined : handlePasteOtp}
              />

              {error ? (
                <p role="alert" className="text-center text-xs font-medium text-jumpa-danger">
                  {error}
                </p>
              ) : statusNotice ? (
                <p role="status" className="text-center text-xs font-medium text-[#15803d]">
                  {statusNotice}
                </p>
              ) : checkingCode ? (
                <p className="animate-pulse text-center text-xs text-jumpa-grey-500">
                  Verifying code...
                </p>
              ) : null}

              <div className="flex justify-center pt-1">
                <InfoNote>
                  Didn’t get a code?{" "}
                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={countdown > 0 || sendingCode}
                    className="cursor-pointer font-semibold text-jumpa-primary-600 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {countdown > 0
                      ? `Resend in ${formatCountdown(countdown)}`
                      : sendingCode
                        ? "Sending..."
                        : "Resend code"}
                  </button>
                </InfoNote>
              </div>
            </div>
          </div>

          <NumericKeypad
            onDigit={(d) => {
              clearError();
              codePin.push(d);
            }}
            onBackspace={() => {
              clearError();
              codePin.backspace();
            }}
            disabled={checkingCode}
            className={KEYPAD_PANEL}
          />
        </div>
      )}

      {/* STEP 3: CREATE NEW PASSWORD */}
      {step === "new-password" && (
        <div className="flex flex-1 flex-col justify-between gap-4">
          <div className="flex flex-col gap-6">
            <AuthHeading title="Set new password">
              Create a 6-digit password. Avoid repeated or sequential digits
            </AuthHeading>

            <div className="flex flex-col gap-4">
              <PinDisplay
                length={6}
                value={newPasswordPin.value}
                error={Boolean(error)}
                autoFocus
                onValueChange={(val) => {
                  clearError();
                  newPasswordPin.set(val);
                }}
              />

              {error && (
                <p role="alert" className="text-center text-xs font-medium text-jumpa-danger">
                  {error}
                </p>
              )}
            </div>
          </div>

          <NumericKeypad
            onDigit={(d) => {
              clearError();
              newPasswordPin.push(d);
            }}
            onBackspace={() => {
              clearError();
              newPasswordPin.backspace();
            }}
            className={KEYPAD_PANEL}
          />
        </div>
      )}

      {/* STEP 4: CONFIRM NEW PASSWORD */}
      {step === "confirm-password" && (
        <div className="flex flex-1 flex-col justify-between gap-4">
          <div className="flex flex-col gap-6">
            <AuthHeading title="Confirm new password">
              Re-enter your 6-digit password to confirm
            </AuthHeading>

            <div className="flex flex-col gap-4">
              <PinDisplay
                length={6}
                value={confirmPasswordPin.value}
                error={Boolean(error)}
                autoFocus
                disabled={submitting}
                onValueChange={(val) => {
                  clearError();
                  confirmPasswordPin.set(val);
                }}
              />

              {error ? (
                <p role="alert" className="text-center text-xs font-medium text-jumpa-danger">
                  {error}
                </p>
              ) : submitting ? (
                <p className="animate-pulse text-center text-xs text-jumpa-grey-500">
                  Resetting password...
                </p>
              ) : null}
            </div>
          </div>

          <NumericKeypad
            onDigit={(d) => {
              clearError();
              confirmPasswordPin.push(d);
            }}
            onBackspace={() => {
              clearError();
              confirmPasswordPin.backspace();
            }}
            disabled={submitting}
            className={KEYPAD_PANEL}
          />
        </div>
      )}

      {/* STEP 5: SUCCESS SHEET */}
      {step === "done" && (
        <SuccessSheet
          title="Password updated"
          description="Your 6-digit login password has been updated. Sign in to continue"
          actionHref="/sign-in"
          actionLabel="Sign in"
        />
      )}
    </AuthScreen>
  );
}
