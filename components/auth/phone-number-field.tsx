"use client";

import { useId, useState } from "react";
import { CountryFlag } from "@/components/ui/country-flag";
import { CountrySheet } from "@/components/ui/country-sheet";
import { ChevronDownSmIcon } from "@/components/ui/icons/chevron-down-sm";
import { GlobeIcon } from "@/components/ui/icons/globe";
import { FIELD_LABEL, FIELD_PILL } from "@/components/ui/text-field";
import { cn } from "@/lib/cn";
import {
  type PhoneCountry,
  splitDialCode,
  withOwnDialCode,
} from "@/lib/phone-countries";

/** Phone number behind a country code selector. A pasted "+233…" moves the selector to Ghana. */
export function PhoneNumberField({
  country,
  value,
  disabled,
  onCountryChange,
  onChange,
}: {
  country: PhoneCountry;
  value: string;
  disabled?: boolean;
  onCountryChange: (country: PhoneCountry) => void;
  onChange: (value: string) => void;
}) {
  const [picking, setPicking] = useState(false);
  const inputId = useId();
  // A code we do not list ("+44…") stays in the input, so the selector must not claim another.
  const ownCode = withOwnDialCode(value) !== null;

  const onType = (typed: string) => {
    const split = splitDialCode(typed);
    if (split) onCountryChange(split.country);
    onChange(split ? split.local : typed);
  };

  const onPick = (next: PhoneCountry) => {
    onCountryChange(next);
    if (ownCode) onChange("");
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={inputId} className={FIELD_LABEL}>
        Enter your Phone Number
      </label>
      <div
        className={cn(
          FIELD_PILL,
          "h-13.5 text-sm leading-4 font-medium text-jumpa-primary-950",
        )}
      >
        <button
          type="button"
          disabled={disabled}
          onClick={() => setPicking(true)}
          aria-haspopup="dialog"
          aria-label={
            ownCode
              ? "Choose a country code"
              : `Country code, ${country.name} ${country.dialCode}`
          }
          className="flex h-full shrink-0 items-center gap-2"
        >
          {ownCode ? (
            <GlobeIcon className="size-5.5 shrink-0" />
          ) : (
            <>
              <CountryFlag code={country.code} className="size-5.5" />
              <span>{country.dialCode}</span>
            </>
          )}
          <ChevronDownSmIcon className="h-1.75 w-2.75 shrink-0" />
        </button>
        <span
          aria-hidden="true"
          className="h-5 w-px shrink-0 bg-jumpa-primary-950/25"
        />
        <input
          id={inputId}
          type="tel"
          name="phone"
          inputMode="tel"
          autoComplete="tel"
          placeholder={country.example ?? "Phone number"}
          value={value}
          disabled={disabled}
          onChange={(event) => onType(event.target.value)}
          className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-jumpa-primary-950/40"
        />
      </div>

      {picking ? (
        <CountrySheet
          value={ownCode ? "" : country.code}
          onPick={onPick}
          onClose={() => setPicking(false)}
          emptyHint="Type your number with its country code instead, like +44."
        />
      ) : null}
    </div>
  );
}
