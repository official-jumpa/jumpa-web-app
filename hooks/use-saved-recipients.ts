"use client";

import { useCallback, useEffect, useState } from "react";

/** A beneficiary row as the API returns it. */
export type SavedRow = {
  _id?: string;
  id?: string;
  name?: string;
  identifier?: string;
  isFavorite?: boolean;
  details?: {
    bankName?: string;
    accountNumber?: string;
    chain?: string;
    walletAddress?: string;
    memo?: string;
  };
};

/** Saved people, then recent ones, for the bank or the crypto flow. */
export function useSavedRecipients(type: "bank" | "wallet") {
  const [rows, setRows] = useState<SavedRow[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    setRows(null);
    try {
      const res = await fetch(`/api/v1/beneficiaries?type=${type}&view=all`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error);
      const { beneficiaries = [], recents = [] } = json.data;
      setRows([...beneficiaries, ...recents]);
    } catch (err) {
      console.warn("[saved recipients]", err);
      setFailed(true);
      setRows([]);
    }
  }, [type]);

  useEffect(() => {
    void load();
  }, [load]);

  return { rows, failed, reload: load };
}
