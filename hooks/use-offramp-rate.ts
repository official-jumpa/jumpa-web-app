"use client";

import { useCallback, useEffect, useState } from "react";
import {
  OFFRAMP_QUOTE_SAMPLE,
  type OfframpRates,
  offrampRates,
} from "@/lib/offramp-quote";

const FAILED = "We couldn't get a rate right now. Please try again.";

type RateState = { rates?: OfframpRates; loading: boolean; error?: string };

/**
 * After-fee naira rate for cashing out `asset` ("solana:usdc"), quoted once per
 * asset. Pass undefined to skip it. `retry` asks again after a failure.
 */
export function useOfframpRate(asset: string | undefined) {
  const [state, setState] = useState<RateState>({ loading: Boolean(asset) });
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` only re-runs the quote
  useEffect(() => {
    if (!asset) {
      setState({ loading: false });
      return;
    }
    // A rate for another asset must never price this one.
    setState({ loading: true });
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch("/api/v1/exchange/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount: OFFRAMP_QUOTE_SAMPLE,
            asset,
            direction: "offramp",
          }),
          signal: controller.signal,
        });
        const data = await res.json().catch(() => null);
        const rates = res.ok && data?.success ? offrampRates(data) : null;
        if (controller.signal.aborted) return;
        setState(
          rates
            ? { rates, loading: false }
            : { loading: false, error: data?.error || FAILED },
        );
      } catch {
        if (controller.signal.aborted) return;
        setState({ loading: false, error: FAILED });
      }
    })();
    return () => controller.abort();
  }, [asset, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}
