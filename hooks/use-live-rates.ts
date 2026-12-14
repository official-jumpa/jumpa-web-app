"use client";

import { useEffect, useState } from "react";
import { type LiveRatesResult, RATES_TTL_MS } from "@/lib/rates";

/** How soon to ask again when the call failed or the server's copy is stale. */
const RETRY_MS = 10_000;

export type LiveRates = LiveRatesResult & {
  /** When the server's copy expires, on this device's clock. */
  refreshAt: number;
};

async function fetchRates(): Promise<LiveRates | null> {
  try {
    const res = await fetch("/api/v1/rates");
    if (!res.ok) return null;
    const data: LiveRatesResult = await res.json();
    // A zero timestamp is the server's cold-start baseline, not a live price.
    if (!data?.tokens || !data.fiatRates || !data.timestamp) return null;
    // Aged on the server's clock, so a wrong device clock cannot skew the countdown.
    const serverNow = Date.parse(res.headers.get("date") ?? "") || Date.now();
    return {
      ...data,
      refreshAt: Date.now() + data.timestamp + RATES_TTL_MS - serverNow,
    };
  } catch {
    return null;
  }
}

/** Live token and fiat rates, asked again when the server's copy expires. Null until they land. */
export function useLiveRates(): LiveRates | null {
  const [rates, setRates] = useState<LiveRates | null>(null);

  useEffect(() => {
    let live = true;
    let timer: number | undefined;

    async function load() {
      const next = await fetchRates();
      if (!live) return;
      if (next) setRates(next);
      const wait = next ? next.refreshAt - Date.now() : 0;
      timer = window.setTimeout(load, wait > 0 ? wait : RETRY_MS);
    }

    void load();
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, []);

  return rates;
}
