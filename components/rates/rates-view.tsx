"use client";

import { useState } from "react";
import { RateCalculator } from "@/components/rates/rate-calculator";
import { RateList } from "@/components/rates/rate-list";
import { RateRefreshBanner } from "@/components/rates/rate-refresh-banner";
import { ScreenHeader } from "@/components/ui/screen-header";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { Select, type SelectOption } from "@/components/ui/select";
import { useLiveRates } from "@/hooks/use-live-rates";
import {
  DEFAULT_RATE_CURRENCY,
  RATE_CURRENCIES,
  RATE_TOKENS,
} from "@/lib/rates";

const TABS = [
  { value: "rates", label: "Rates" },
  { value: "calculator", label: "Calculator" },
] as const;

type Tab = (typeof TABS)[number]["value"];

const CURRENCY_OPTIONS: SelectOption[] = RATE_CURRENCIES.map(
  ({ code, flag }) => ({ value: code, label: code, icon: flag }),
);

/** Currency Rates: the rate list and a calculator, both read from one live feed. */
export function RatesView() {
  const [tab, setTab] = useState<Tab>("rates");
  const [currency, setCurrency] = useState(DEFAULT_RATE_CURRENCY);
  const rates = useLiveRates();

  // Names and marks show at once; the figures fill in when the rates land.
  const tokens = rates?.tokens ?? RATE_TOKENS;
  const currencyOption =
    CURRENCY_OPTIONS.find((option) => option.value === currency) ??
    CURRENCY_OPTIONS[0];

  return (
    <div className="flex min-h-dvh flex-col gap-3 px-4.5 pt-[calc(env(safe-area-inset-top)+21px)] pb-12">
      <ScreenHeader
        round
        back="/home"
        title="Currency Rates"
        titleWeight="medium"
        action={
          <Select
            label="Rate currency"
            variant="currency"
            value={currency}
            onValueChange={setCurrency}
            options={CURRENCY_OPTIONS}
          />
        }
      />

      <div className="mt-1.75 flex flex-col gap-3">
        <SegmentedToggle
          variant="tabs"
          slide
          options={TABS}
          value={tab}
          onChange={setTab}
        />
        <RateRefreshBanner refreshAt={rates?.refreshAt} />
      </div>

      {/* Both stay mounted, so a typed amount or search survives a look at the other tab. */}
      <div hidden={tab !== "rates"}>
        <RateList
          tokens={tokens}
          fiatRates={rates?.fiatRates}
          currency={currency}
        />
      </div>
      <div hidden={tab !== "calculator"}>
        <RateCalculator
          tokens={tokens}
          fiatRates={rates?.fiatRates}
          currency={currency}
          currencyOption={currencyOption}
        />
      </div>
    </div>
  );
}
