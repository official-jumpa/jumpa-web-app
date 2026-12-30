"use client";

import { BalancePill } from "@/components/send/flow/balance-pill";
import { useNairaBalance } from "@/hooks/use-naira-balance";
import { useWalletBalance } from "@/hooks/use-wallet-balance";

/** Naira for anyone with a Naira account, their dollar total for everyone else. */
export function ScanBalance() {
  const { ready, hasAccount, label } = useNairaBalance();

  if (ready && !hasAccount) return <DollarBalance />;
  return <BalancePill tone="dark" value={label} />;
}

/** Its own component, so the wallet is only asked for when it is the one shown. */
function DollarBalance() {
  const { ready, formatted } = useWalletBalance();
  return <BalancePill tone="dark" value={ready ? formatted : null} />;
}
