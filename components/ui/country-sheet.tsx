"use client";

import { useState } from "react";
import { CountryFlag } from "@/components/ui/country-flag";
import { CheckSmIcon } from "@/components/ui/icons/check-sm";
import { SheetPortal } from "@/components/ui/sheet-portal";
import { cn } from "@/lib/cn";
import { type PhoneCountry, searchPhoneCountries } from "@/lib/phone-countries";

/** Searchable country list with dial codes. Picking a row closes the sheet. */
export function CountrySheet({
  value,
  onPick,
  onClose,
  emptyHint,
}: {
  /** ISO code of the current pick. */
  value: string;
  onPick: (country: PhoneCountry) => void;
  onClose: () => void;
  /** What to do instead when the search finds nothing. */
  emptyHint?: string;
}) {
  const [query, setQuery] = useState("");
  const matches = searchPhoneCountries(query);

  return (
    <SheetPortal look="picker" onClose={onClose}>
      <h2 className="text-lg leading-6 font-semibold tracking-[-0.015em] text-jumpa-neutral-900">
        Select your country
      </h2>

      <div className="mt-3 flex h-11.5 w-full items-center gap-2.5 rounded-pill border border-[#ebe4f7] bg-[#faf8ff] px-4 focus-within:border-jumpa-primary-600 focus-within:bg-jumpa-white">
        <svg
          viewBox="0 0 20 20"
          fill="none"
          aria-hidden="true"
          className="size-4 shrink-0 text-jumpa-grey-500"
        >
          <circle
            cx="9"
            cy="9"
            r="5.75"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <path
            d="M13.5 13.5L17 17"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
        <input
          type="text"
          enterKeyHint="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Search country"
          placeholder="Search country or code"
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-sm font-medium text-jumpa-neutral-900 outline-none placeholder:font-normal placeholder:text-jumpa-neutral-400"
        />
      </div>

      {/* Fixed height so the sheet does not jump while filtering. A drag inside a
          scrolled list scrolls it instead of pulling the sheet down. */}
      <ul
        onPointerDown={(event) => {
          if (event.currentTarget.scrollTop > 0) event.stopPropagation();
        }}
        className="mt-3 flex h-[min(20rem,50dvh)] flex-col gap-1.5 overflow-y-auto overscroll-contain"
      >
        {matches.map((country) => {
          const picked = country.code === value;
          const tinted = picked || country.pinned;
          return (
            <li key={country.code} className="shrink-0">
              <button
                type="button"
                onClick={() => {
                  onPick(country);
                  onClose();
                }}
                aria-pressed={picked}
                className={cn(
                  "tap flex h-13 w-full cursor-pointer items-center gap-3 rounded-2xl px-4 text-left text-sm font-medium text-jumpa-neutral-900 transition-colors",
                  picked
                    ? "bg-[#f5efff] inset-ring-[1.5px] inset-ring-jumpa-primary-600"
                    : tinted
                      ? "bg-[#faf8ff] hover:bg-[#f5efff]"
                      : "hover:bg-jumpa-neutral-50 active:bg-jumpa-neutral-50",
                )}
              >
                <CountryFlag code={country.code} className="size-6 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{country.name}</span>
                <span
                  className={cn(
                    "tabular-nums text-[13px]",
                    picked
                      ? "font-semibold text-jumpa-primary-600"
                      : "text-jumpa-grey-500",
                  )}
                >
                  {country.dialCode}
                </span>
                {picked ? (
                  <CheckSmIcon className="h-2.75 w-3.5 shrink-0 text-jumpa-primary-600" />
                ) : null}
              </button>
            </li>
          );
        })}
        {matches.length === 0 ? (
          <li className="px-5 pt-6 text-center text-sm text-jumpa-grey-500">
            No country matches “{query.trim()}”
            {emptyHint ? ` — ${emptyHint}` : null}
          </li>
        ) : null}
      </ul>
    </SheetPortal>
  );
}
