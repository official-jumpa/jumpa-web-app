"use client";

import { useId, useState } from "react";
import { CountryFlag } from "@/components/ui/country-flag";
import { CountrySheet } from "@/components/ui/country-sheet";
import { ChevronDownSmIcon } from "@/components/ui/icons/chevron-down-sm";
import { FIELD_LABEL, FIELD_PILL } from "@/components/ui/text-field";
import { useSignUpCountry } from "@/hooks/use-sign-up-country";
import { cn } from "@/lib/cn";

/** Country on the first sign-up screen. The phone step opens on its dial code. */
export function SignUpCountryField() {
  // TODO(backend): save the pick on the account. It only lives in this tab today; the create
  // hook in lib/auth.ts stores the IP's country unless it is handed a `country`.
  const { country, pickCountry } = useSignUpCountry();
  const [picking, setPicking] = useState(false);
  const labelId = useId();
  const valueId = useId();

  return (
    <div className="flex flex-col gap-1.5">
      <span id={labelId} className={FIELD_LABEL}>
        Country
      </span>
      <button
        type="button"
        onClick={() => setPicking(true)}
        aria-haspopup="dialog"
        aria-labelledby={`${labelId} ${valueId}`}
        className={cn(
          FIELD_PILL,
          "h-12.5 w-full cursor-pointer justify-between text-[15px] leading-5 font-medium text-jumpa-neutral-900",
        )}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <CountryFlag code={country.code} className="size-5.5 shrink-0" />
          <span id={valueId} className="truncate">
            {country.name}
          </span>
        </span>
        <ChevronDownSmIcon className="h-1.75 w-2.75 shrink-0 text-jumpa-grey-500" />
      </button>

      {picking ? (
        <CountrySheet
          value={country.code}
          onPick={pickCountry}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </div>
  );
}
