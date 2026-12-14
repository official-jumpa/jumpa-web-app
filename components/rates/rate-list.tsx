"use client";

import Image from "next/image";
import { Fragment, useState } from "react";
import {
  SettingCard,
  SettingRule,
} from "@/components/settings/setting-section";
import { SearchAltIcon } from "@/components/ui/icons/search-alt";
import { getAssetLogo } from "@/lib/assets";
import { formatRate, type LiveRatesResult, type RateToken } from "@/lib/rates";

/** The Rates tab: what every token is worth in the chosen currency. */
export function RateList({
  tokens,
  fiatRates,
  currency,
}: {
  tokens: RateToken[];
  /** Undefined until the live rates land; rows hold a skeleton meanwhile. */
  fiatRates?: LiveRatesResult["fiatRates"];
  currency: string;
}) {
  const [query, setQuery] = useState("");

  const term = query.trim().toLowerCase();
  const matches = term
    ? tokens.filter((token) =>
        [token.symbol, token.name].some((field) =>
          field.toLowerCase().includes(term),
        ),
      )
    : tokens;

  return (
    <div className="flex flex-col gap-3">
      {/* h-14.5 — the design's stroke is inside, a CSS border is outside. */}
      <label className="flex h-14.5 w-full items-center gap-2 rounded-pill border border-jumpa-neutral-60 bg-jumpa-neutral-50 pr-5.25 pl-4">
        <SearchAltIcon
          aria-hidden="true"
          className="size-6 shrink-0 text-jumpa-primary-950"
        />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search for Rates"
          aria-label="Search for Rates"
          className="w-full min-w-0 bg-transparent text-sm leading-4 font-medium text-jumpa-primary-950 outline-none placeholder:text-jumpa-primary-950"
        />
      </label>

      {matches.length === 0 ? (
        <p className="mt-7 text-center text-sm text-jumpa-neutral-400">
          No rate matches &ldquo;{query}&rdquo;.
        </p>
      ) : (
        <SettingCard>
          {matches.map((token, index) => (
            <Fragment key={token.symbol}>
              {index > 0 ? <SettingRule /> : null}
              <div className="flex items-center justify-between gap-1.5">
                <span className="flex min-w-0 items-center gap-2">
                  {/* Resolved from the symbol so the mark cannot disagree. */}
                  <Image
                    src={getAssetLogo(token.symbol)}
                    alt=""
                    width={32}
                    height={32}
                    className="size-8 shrink-0 rounded-full object-contain"
                  />
                  <span className="truncate text-sm leading-4 font-semibold text-jumpa-black">
                    {token.symbol}
                  </span>
                </span>
                {fiatRates && token.usd ? (
                  <span className="shrink-0 text-sm leading-4 font-medium text-jumpa-black">
                    {formatRate(token, currency, fiatRates)}
                  </span>
                ) : (
                  <span className="h-4 w-20 animate-pulse rounded-pill bg-jumpa-neutral-100" />
                )}
              </div>
            </Fragment>
          ))}
        </SettingCard>
      )}
    </div>
  );
}
