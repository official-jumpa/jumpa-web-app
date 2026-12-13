"use client";

import { useCallback, useEffect, useState } from "react";
import type { BillKind } from "@/models/BillPayment";

export interface RecentBillNumber {
  phone: string;
  network: string;
  lastUsedAt: string;
}

const MAX_RECENT = 5;
const recentCache = new Map<BillKind, RecentBillNumber[]>();

/**
 * Optimistically prepends a newly used recipient into the client cache
 * so it appears immediately on the user's next top-up without waiting for a refetch.
 */
export function rememberRecentBillNumber(
  kind: BillKind,
  phone: string,
  network: string,
) {
  const existing = recentCache.get(kind) ?? [];
  const next: RecentBillNumber[] = [
    { phone, network, lastUsedAt: new Date().toISOString() },
    ...existing.filter((item) => item.phone !== phone),
  ].slice(0, MAX_RECENT);
  recentCache.set(kind, next);
}

/**
 * Fetches the authenticated user's last 5 unique recipients for Airtime or Data.
 */
export function useRecentBillNumbers(kind?: BillKind) {
  const [recipients, setRecipients] = useState<RecentBillNumber[]>(() =>
    kind ? (recentCache.get(kind) ?? []) : [],
  );
  const [loading, setLoading] = useState<boolean>(
    () => Boolean(kind) && !recentCache.has(kind!),
  );

  const fetchRecent = useCallback(
    async (signal?: AbortSignal) => {
      if (!kind) {
        setRecipients([]);
        setLoading(false);
        return;
      }
      if (!recentCache.has(kind)) setLoading(true);
      try {
        const res = await fetch(`/api/v1/bills/recent?kind=${kind}`, {
          cache: "no-store",
          signal,
        });
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        if (data?.success && Array.isArray(data.recipients)) {
          const list: RecentBillNumber[] = data.recipients.slice(0, MAX_RECENT);
          recentCache.set(kind, list);
          setRecipients(list);
        }
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          console.warn("[useRecentBillNumbers] Failed to load:", err);
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [kind],
  );

  useEffect(() => {
    if (!kind) {
      setRecipients([]);
      setLoading(false);
      return;
    }
    const cached = recentCache.get(kind);
    if (cached) setRecipients(cached);

    const controller = new AbortController();
    void fetchRecent(controller.signal);
    return () => controller.abort();
  }, [kind, fetchRecent]);

  return { recipients, loading, refresh: () => void fetchRecent() };
}
