import { useCallback, useEffect, useState } from "react";
import { onBalanceRefresh } from "@/lib/client-events";

export interface WalletToken {
  symbol: string;
  balance: number;
  /** What can actually move: below `balance` for XLM, which keeps a reserve. */
  spendable: number;
  priceUsd: number;
  network: string;
  isTestnet: boolean;
}

/** Holdings straight off `/api/v1/wallet`, refreshed after any send. Mainnet only unless asked. */
export function useWalletTokens({
  enabled = true,
  includeTestnet = false,
}: {
  /** Off until the screen needs them, so nothing is fetched for a Naira-only visit. */
  enabled?: boolean;
  includeTestnet?: boolean;
} = {}) {
  const [tokens, setTokens] = useState<WalletToken[]>([]);
  const [ready, setReady] = useState(false);
  /** The last read didn't come back, so a missing token may still be held. */
  const [failed, setFailed] = useState(false);

  const load = useCallback(async (refresh = false) => {
    try {
      const res = await fetch(
        `/api/v1/wallet?fields=balance${refresh ? "&refresh=true" : ""}`,
        { cache: "no-store" },
      );
      if (!res.ok) return setFailed(true);
      const json = await res.json();
      const list: {
        symbol?: string;
        balance?: string;
        spendable?: string;
        priceUsd?: string;
        network?: string;
        isTestnet?: boolean;
      }[] = json.data?.tokens ?? [];
      setTokens(
        list
          .filter((t) => t.symbol && (includeTestnet || !t.isTestnet))
          .map((t) => {
            const balance = Number.parseFloat(t.balance ?? "") || 0;
            return {
              symbol: String(t.symbol).toUpperCase(),
              balance,
              spendable: t.spendable ? Number.parseFloat(t.spendable) || 0 : balance,
              priceUsd: Number.parseFloat(t.priceUsd ?? "") || 0,
              network: (t.network ?? "").toLowerCase(),
              isTestnet: Boolean(t.isTestnet),
            };
          }),
      );
      setReady(true);
      setFailed(false);
    } catch (err) {
      console.error("[wallet tokens]", err);
      setFailed(true);
    }
  }, [includeTestnet]);

  useEffect(() => {
    if (!enabled) return;
    load();
    return onBalanceRefresh(() => load(true));
  }, [enabled, load]);

  return { tokens, ready, failed };
}

/** The holding that pays for `token` on `chain`; chain keys match `NETWORK_CONFIGS`. */
export function findHolding(
  tokens: WalletToken[],
  token: string,
  chain: string,
  testnet = false,
): WalletToken | undefined {
  return tokens.find(
    (t) =>
      t.symbol === token &&
      t.isTestnet === testnet &&
      t.network.includes(chain),
  );
}
