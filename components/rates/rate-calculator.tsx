"use client";

import { useState } from "react";
import { assetOptions, QuoteLeg } from "@/components/transfer/quote-leg";
import { CircleInformationIcon } from "@/components/ui/icons/circle-information";
import type { SelectOption } from "@/components/ui/select";
import {
  formatRate,
  type LiveRatesResult,
  RATE_TOKENS,
  RATES_TTL_MS,
  type RateToken,
} from "@/lib/rates";
import { decimalsFor, formatUsd } from "@/lib/token-amount";
import { formatAmount, sanitiseAmount } from "@/lib/transfer";

const TOKEN_OPTIONS = assetOptions(RATE_TOKENS.map(({ symbol }) => symbol));

/** What the calculator opens on: a round figure, so there is a result to read straight away. */
const DEFAULT_TOKEN = "USDT";
const DEFAULT_AMOUNT = "100";

/** A step up from the convert screens' legs: here the figure is the whole point. */
const AMOUNT_TEXT =
  "w-full min-w-0 truncate bg-transparent text-lg leading-6 font-semibold tracking-jumpa-snug text-jumpa-black";
const DETAIL = "flex items-center justify-between gap-3 text-xs leading-4";

/** The Calculator tab: a token amount priced off the same rates the list shows. */
export function RateCalculator({
  tokens,
  fiatRates,
  currency,
  currencyOption,
}: {
  tokens: RateToken[];
  /** Undefined until the live rates land. */
  fiatRates?: LiveRatesResult["fiatRates"];
  currency: string;
  /** Flag and code for the receive leg; the header's picker is what changes it. */
  currencyOption: SelectOption;
}) {
  const [symbol, setSymbol] = useState(DEFAULT_TOKEN);
  const [amount, setAmount] = useState(DEFAULT_AMOUNT);

  const token = tokens.find((entry) => entry.symbol === symbol);
  const fiat = fiatRates?.[currency];
  const usd = token?.usd ? Number(amount || 0) * token.usd : undefined;
  const received = usd !== undefined && fiat ? usd * fiat.perUsd : undefined;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-4 rounded-surface bg-jumpa-neutral-95 px-2.5 pt-3 pb-4">
        <div className="flex flex-col gap-1">
          <QuoteLeg
            label="You send"
            symbol={symbol}
            options={TOKEN_OPTIONS}
            onSymbolChange={(next) => {
              setSymbol(next);
              setAmount((typed) => sanitiseAmount(typed, decimalsFor(next)));
            }}
          >
            <input
              value={formatAmount(amount)}
              onChange={(event) =>
                setAmount(
                  sanitiseAmount(event.target.value, decimalsFor(symbol)),
                )
              }
              inputMode="decimal"
              aria-label={`Amount in ${symbol}`}
              placeholder="0"
              className={`${AMOUNT_TEXT} caret-jumpa-primary-600 outline-none`}
            />
          </QuoteLeg>

          <QuoteLeg
            label="You receive"
            symbol={currency}
            options={[currencyOption]}
            onSymbolChange={() => {}}
            locked
          >
            <output aria-live="polite" className={AMOUNT_TEXT}>
              {received === undefined || !fiat
                ? "—"
                : `${fiat.symbol}${received.toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}`}
            </output>
          </QuoteLeg>
        </div>

        <span className="-mb-px block h-px w-full bg-jumpa-neutral-200" />

        <dl className="flex flex-col gap-3 px-2.5">
          <div className={DETAIL}>
            <dt className="text-jumpa-ink-muted">Exchange rate</dt>
            <dd className="font-semibold text-jumpa-black">
              {token && fiatRates
                ? formatRate(token, currency, fiatRates)
                : "—"}
            </dd>
          </div>
          {/* The dollar leg is the result itself when the currency is dollars. */}
          {currency === "USD" ? null : (
            <div className={DETAIL}>
              <dt className="text-jumpa-ink-muted">Value in USD</dt>
              <dd className="font-semibold text-jumpa-black">
                {usd === undefined ? "—" : formatUsd(usd)}
              </dd>
            </div>
          )}
        </dl>
      </div>

      <p className="flex gap-2 px-1 text-xs leading-4.5 text-jumpa-ink-muted">
        <CircleInformationIcon className="mt-px size-4 shrink-0 text-jumpa-primary-600" />
        <span>
          Rates refresh every {RATES_TTL_MS / 60_000} minutes. This is an
          estimate at the current rate; the exact amount, with any fee, is shown
          before you confirm a conversion.
        </span>
      </p>
    </div>
  );
}
