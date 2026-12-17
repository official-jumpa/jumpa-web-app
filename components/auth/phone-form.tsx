"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { InfoNote } from "@/components/auth/info-note";
import { PhoneNumberField } from "@/components/auth/phone-number-field";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { useSignUpCountry } from "@/hooks/use-sign-up-country";
import {
  type PhoneCountry,
  toE164,
  withOwnDialCode,
} from "@/lib/phone-countries";
import {
  hasLivePhoneCode,
  recordPhoneCodeSent,
  SIGN_UP_FLOW,
  SIGN_UP_KEYS,
  writeSignUpValue,
} from "@/lib/sign-up";
import { isValidNigerianPhone } from "@/lib/validations/bills.validation";

/** Phone number entry. Texts a code to Nigerian numbers; any other is saved unverified. */
export function PhoneForm({ nextHref }: { nextHref: string }) {
  const router = useRouter();
  const { country: signUpCountry } = useSignUpCountry();
  const [picked, setPicked] = useState<PhoneCountry | null>(null);
  const country = picked ?? signUpCountry;
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [skipping, setSkipping] = useState(false);

  const ownCode = withOwnDialCode(phone) !== null;
  // TODO(backend): drop this split for Ghana once our SMS provider covers +233.
  const isInternational =
    phone.trim() !== "" && (ownCode || country.code !== "NG");

  const handleSkip = async (phoneToSave?: string) => {
    if (submitting || skipping) return;
    setSkipping(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/verify-phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "skip", phone: phoneToSave || undefined }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setError(data.error || "Failed to skip phone verification");
        setSkipping(false);
        setSubmitting(false);
        return;
      }

      if (phoneToSave) {
        writeSignUpValue(SIGN_UP_KEYS.phone, phoneToSave);
      }

      const fromParam =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("from")
          : null;
      if (fromParam === "profile") {
        router.push("/profile");
        return;
      }
      if (fromParam === "bank") {
        router.push("/ngn-account");
        return;
      }

      // Check next onboarding step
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

      router.push(SIGN_UP_FLOW.password);
    } catch (err: any) {
      console.error("[PhoneForm] Error skipping verification:", err);
      setError(err?.message || "Failed to proceed. Please try again.");
      setSkipping(false);
      setSubmitting(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || skipping) return;

    if (!phone.trim()) {
      setError("Please enter your phone number");
      return;
    }

    const canonicalPhone = toE164(phone, country);

    // If international number, save unverified and proceed directly to password setup
    if (isInternational) {
      if (!canonicalPhone) {
        setError(
          ownCode
            ? "Please enter a valid international phone number"
            : `Please enter a valid phone number for ${country.name}`,
        );
        return;
      }
      setSubmitting(true);
      await handleSkip(canonicalPhone);
      return;
    }

    if (!canonicalPhone || !isValidNigerianPhone(canonicalPhone)) {
      setError(
        `Please enter a valid Nigerian mobile number, like ${country.example}`,
      );
      return;
    }

    const targetNextHref = (() => {
      if (typeof window === "undefined") return nextHref;
      const from = new URLSearchParams(window.location.search).get("from");
      if (!from) return nextHref;
      const sep = nextHref.includes("?") ? "&" : "?";
      return `${nextHref}${sep}from=${encodeURIComponent(from)}`;
    })();

    // Back on this screen with a code still on its way: reuse it rather than spend another send.
    if (hasLivePhoneCode(canonicalPhone)) {
      router.push(targetNextHref);
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/verify-phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send", phone: canonicalPhone }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.success) {
        setError(data.error || "Failed to send verification code");
        setSubmitting(false);
        return;
      }

      const challengeId = data.data?.challengeId || data.challengeId;
      if (challengeId) {
        recordPhoneCodeSent(canonicalPhone, challengeId);
      } else {
        writeSignUpValue(SIGN_UP_KEYS.phone, canonicalPhone);
      }
      router.push(targetNextHref);
    } catch (err: any) {
      console.error("[PhoneForm] Error sending OTP:", err);
      setError(
        err?.message || "Failed to send verification code. Please try again.",
      );
      setSubmitting(false);
    }
  };

  const saving = submitting && isInternational;

  return (
    <form onSubmit={handleSubmit} className="flex w-full flex-col gap-12.75">
      <div className="flex flex-col gap-2">
        <PhoneNumberField
          country={country}
          value={phone}
          disabled={submitting || skipping}
          onCountryChange={(next) => {
            setPicked(next);
            setError(null);
          }}
          onChange={(next) => {
            setPhone(next);
            setError(null);
          }}
        />
        <FieldError>{error ?? undefined}</FieldError>

        {isInternational && !error ? (
          <InfoNote tone="brand" className="mt-1">
            SMS verification is supported for Nigerian numbers (+234) only. You
            can save your number and continue without verification
          </InfoNote>
        ) : null}
      </div>

      <div className="flex flex-col gap-6">
        <Button
          type="submit"
          variant="gradient"
          size="lg"
          disabled={submitting || skipping}
        >
          {submitting
            ? saving
              ? "Saving..."
              : "Sending code..."
            : isInternational
              ? "Save & Continue"
              : "Continue"}
        </Button>

        <button
          type="button"
          onClick={() => handleSkip()}
          disabled={submitting || skipping}
          className="tap self-center text-base font-medium text-jumpa-primary-950 disabled:opacity-50"
        >
          {skipping && !saving ? "Skipping..." : "Skip for now"}
        </button>
      </div>
    </form>
  );
}
