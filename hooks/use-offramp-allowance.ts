"use client";

import { useEffect, useState } from "react";
import type { OfframpAllowance } from "@/lib/chains/offramp-transfer";

/**
 * Balance, network fee and max for cashing out `asset` ("solana:usdc").
 * Null until read, where no fee applies (Stellar), or when the read fails:
 * the server checks again before anything is sent.
 */
export function useOfframpAllowance(
  asset: string | undefined,
): OfframpAllowance | null {
  const [allowance, setAllowance] = useState<OfframpAllowance | null>(null);

  useEffect(() => {
    setAllowance(null);
    if (!asset) return;
    const controller = new AbortController();
    fetch(
      `/api/v1/exchange/offramp/allowance?asset=${encodeURIComponent(asset)}`,
      { signal: controller.signal },
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!controller.signal.aborted && json?.data) setAllowance(json.data);
      })
      .catch(() => {
        // Aborted, or offline: the screen falls back to the plain balance.
      });
    return () => controller.abort();
  }, [asset]);

  return allowance;
}
