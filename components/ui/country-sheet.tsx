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
      <h2 className="text-lg leading-5.75 font-medium text-jumpa-black">
        Select your country
      </h2>

      <input
        type="text"
        enterKeyHint="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label="Search country"
        placeholder="Search country"
        autoComplete="off"
        className="mt-3 h-12 w-full rounded-pill bg-jumpa-primary-50 px-5 text-sm font-medium text-jumpa-black outline-none placeholder:text-jumpa-black/40"
      />

      {/* Fixed height so the sheet does not jump while filtering. A drag inside a
          scrolled list scrolls it instead of pulling the sheet down. */}
      <ul
        onPointerDown={(event) => {
          if (event.currentTarget.scrollTop > 0) event.stopPropagation();
        }}
        className="mt-3 flex h-[min(20rem,50dvh)] flex-col gap-2.5 overflow-y-auto overscroll-contain"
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
                  "tap flex h-14 w-full items-center gap-3 rounded-pill px-5 text-left text-sm font-medium text-jumpa-black",
                  tinted ? "bg-jumpa-primary-50" : "active:bg-jumpa-neutral-50",
                  picked && "inset-ring-[1.5px] inset-ring-jumpa-primary-950",
                )}
              >
                <CountryFlag code={country.code} className="size-7" />
                <span className="min-w-0 flex-1 truncate">{country.name}</span>
                <span className={tinted ? "text-jumpa-primary-950" : undefined}>
                  {country.dialCode}
                </span>
                {picked ? (
                  <CheckSmIcon className="h-2.75 w-3.5 shrink-0 text-jumpa-primary-950" />
                ) : null}
              </button>
            </li>
          );
        })}
        {matches.length === 0 ? (
          <li className="px-5 pt-6 text-center text-sm text-jumpa-neutral-500">
            No country matches “{query.trim()}”.
            {emptyHint ? ` ${emptyHint}` : null}
          </li>
        ) : null}
      </ul>
    </SheetPortal>
  );
}
