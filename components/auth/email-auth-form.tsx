"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { MailIcon } from "@/components/ui/icons/mail";
import { UsersIcon } from "@/components/ui/icons/users";
import { LockIcon } from "@/components/ui/icons/lock";
import { TextField } from "@/components/ui/text-field";
import { emailOtp } from "@/lib/auth-client";
import {
  writeSignUpEmail,
  writeSignUpReferral,
  readSignUpReferral,
} from "@/lib/sign-up";
import {
  normalizeEmail,
  hasPlusAlias,
  isEmailBlacklisted,
} from "@/lib/utils/email-policy";

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function EmailAuthForm({
  nextHref = "/sign-up/verify-code",
  showReferralField = false,
}: {
  nextHref?: string;
  showReferralField?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const emailInputRef = useRef<HTMLInputElement>(null);

  const [email, setEmail] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [isFromUrl, setIsFromUrl] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // 1. Check URL search param first (?ref=...)
    const urlRef = searchParams?.get("ref")?.trim();
    if (urlRef) {
      const clean = urlRef.toUpperCase();
      setReferralCode(clean);
      setIsFromUrl(true);
      writeSignUpReferral(clean);
      return;
    }

    // 2. Check stored signup referral or cookie
    const storedRef = readSignUpReferral();
    if (storedRef) {
      setReferralCode(storedRef);
      setIsFromUrl(false);
      return;
    }

    // 3. Fallback: inspect document.cookie for jumpa_ref
    if (typeof document !== "undefined") {
      const match = document.cookie.match(/(?:^|;\s*)jumpa_ref=([^;]+)/);
      if (match?.[1]) {
        try {
          const cookieVal = decodeURIComponent(match[1]).trim().toUpperCase();
          if (cookieVal) {
            setReferralCode(cookieVal);
            setIsFromUrl(true);
            writeSignUpReferral(cookieVal);
          }
        } catch {
          // ignore cookie decode error
        }
      }
    }
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) {
      setError("Enter your email address");
      emailInputRef.current?.focus();
      return;
    }
    if (!isValidEmail(trimmed)) {
      setError("Enter a valid email address");
      emailInputRef.current?.focus();
      return;
    }

    if (hasPlusAlias(trimmed)) {
      setError("Email aliases are not allowed");
      emailInputRef.current?.focus();
      return;
    }

    if (isEmailBlacklisted(trimmed)) {
      setError("This account has been suspended");
      emailInputRef.current?.focus();
      return;
    }

    const cleanEmail = normalizeEmail(trimmed);

    // Save referral code if user provided one or if populated from URL
    const cleanRef = referralCode.trim().toUpperCase();
    if (cleanRef) {
      writeSignUpReferral(cleanRef);
      // Also ensure cookie is set so server auth hooks receive it
      if (typeof document !== "undefined") {
        document.cookie = `jumpa_ref=${encodeURIComponent(cleanRef)}; path=/; max-age=${7 * 24 * 60 * 60}; SameSite=Lax`;
      }
    }

    setLoading(true);
    setError(null);

    try {
      writeSignUpEmail(cleanEmail);

      const res = await emailOtp.sendVerificationOtp({
        email: cleanEmail,
        type: "sign-in",
      });

      if (res.error) {
        console.error("[EmailAuthForm] Error sending OTP:", res.error);
        setError(
          (res.error.message || "Failed to send verification code").replace(
            /\.+$/,
            "",
          ),
        );
        setLoading(false);
        return;
      }

      setLoading(false);
      router.push(nextHref);
    } catch (err) {
      console.error("[EmailAuthForm] OTP dispatch failed:", err);
      const msg = err instanceof Error ? err.message : "Failed to send code";
      setError(msg.replace(/\.+$/, ""));
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex w-full flex-col gap-5"
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <TextField
            inputRef={emailInputRef}
            label="Email address"
            type="email"
            name="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="you@example.com"
            value={email}
            error={Boolean(error)}
            onChange={(e) => {
              setEmail(e.target.value);
              if (error) setError(null);
            }}
            icon={<MailIcon />}
            trailing={
              email ? (
                <button
                  type="button"
                  aria-label="Clear email"
                  onClick={() => {
                    setEmail("");
                    if (error) setError(null);
                    emailInputRef.current?.focus();
                  }}
                  className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full bg-jumpa-neutral-200/80 text-jumpa-neutral-600 transition-colors hover:bg-jumpa-neutral-200"
                >
                  <svg viewBox="0 0 12 12" fill="none" className="size-3">
                    <path
                      d="M3 3L9 9M9 3L3 9"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              ) : null
            }
          />
          {error ? (
            <p
              role="alert"
              className="pl-1 text-xs leading-4 font-medium text-jumpa-danger"
            >
              {error}
            </p>
          ) : null}
        </div>

        {showReferralField && (
          <TextField
            label={
              isFromUrl ? (
                "Referral code"
              ) : (
                <>
                  Referral code{" "}
                  <span className="font-normal text-jumpa-neutral-400">
                    (optional)
                  </span>
                </>
              )
            }
            type="text"
            name="referralCode"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            placeholder="e.g. R7K9WZ"
            value={referralCode}
            readOnly={isFromUrl}
            onChange={(e) => {
              if (!isFromUrl) {
                setReferralCode(
                  e.target.value.replace(/\s+/g, "").toUpperCase(),
                );
              }
            }}
            icon={<UsersIcon />}
            trailing={
              isFromUrl ? (
                <span
                  className="flex items-center gap-1 text-[11px] font-medium text-jumpa-neutral-400"
                  title="Referral code applied from invite link"
                >
                  <LockIcon className="size-3.5" />
                  <span>Locked</span>
                </span>
              ) : null
            }
            className={isFromUrl ? "opacity-90" : ""}
          />
        )}
      </div>

      <Button
        type="submit"
        variant="gradient"
        disabled={loading}
        className="h-12.5 cursor-pointer text-[15px] disabled:opacity-50"
      >
        {loading ? "Sending code..." : "Continue"}
      </Button>
    </form>
  );
}
