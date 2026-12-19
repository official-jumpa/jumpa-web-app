"use client";

import { useEffect, useState } from "react";

const DEBOUNCE_MS = 450;

export type OfframpQuote = {
  /** Naira received for the typed crypto amount. */
  received?: number;
  /** Naira per 1 token. */
  rate?: number;
  /** Tokens `received` was quoted for; it lags the field while a new quote loads. */
  amount?: number;
  loading: boolean;
  error?: string;
};

/** Live stablecoin → Naira quote via POST /api/v1/exchange/quote (direction: "offramp"). */
export function useOfframpQuote(amount: number, asset: string): OfframpQuote {
  const [quote, setQuote] = useState<OfframpQuote>({ loading: false });

  useEffect(() => {
    if (!(amount > 0)) {
      setQuote({ loading: false });
      return;
    }

    setQuote((prev) => ({ ...prev, loading: true, error: undefined }));
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch("/api/v1/exchange/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ amount, asset, direction: "offramp" }),
          signal: controller.signal,
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || "Couldn't get a conversion rate.");
        }
        const raw = Number(data.rate);
        const received = Number(data.destination?.amount ?? 0);
        setQuote({
          loading: false,
          received,
          rate: raw > 0 && raw < 1 ? 1 / raw : raw,
          amount,
        });
      } catch (err) {
        if (controller.signal.aborted) return;
        setQuote({
          loading: false,
          error:
            err instanceof Error
              ? err.message
              : "Couldn't get a conversion rate.",
        });
      }
    }, DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [amount, asset]);

  return quote;
}
