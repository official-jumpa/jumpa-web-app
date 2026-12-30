"use client";

import { useEffect, useState } from "react";
import { useNgnAccount } from "@/hooks/use-ngn-account";

/**
 * The Naira balance for the scan and send screens. Its cache only exists in the
 * browser, so it reads as "not in yet" until mounted and the server's HTML matches.
 */
export function useNairaBalance() {
  const { isReady, hasNgnAccount, ngnBalance, rawBalance, refresh } =
    useNgnAccount();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    // The cached figure shows first; this replaces it when it is over a minute old.
    void refresh();
  }, [refresh]);

  const ready = mounted && isReady;
  return {
    ready,
    hasAccount: hasNgnAccount,
    balance: ready ? rawBalance : 0,
    label: ready ? ngnBalance : null,
  };
}
