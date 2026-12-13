import type { Metadata } from "next";
import { AssetPicker } from "@/components/assets/asset-picker";
import { CryptoToNairaView } from "@/components/receive/crypto-to-naira-view";
import type { NairaAccountSummary } from "@/components/receive/naira-bank-details-card";
import { NairaDepositView } from "@/components/receive/naira-deposit-view";
import { ReceiveOptionList } from "@/components/transfer/receive-options";
import { ScreenHeader } from "@/components/ui/screen-header";
import { environment } from "@/lib/environment";
import { getUserNgnAccount } from "@/lib/functions/ngnFunctions";
import { getCachedAuthSession } from "@/lib/functions/permissionFunctions";
import { findWalletForUser } from "@/lib/functions/walletFunctions";
import {
  isNairaToken,
  NAIRA_TOKENS,
  type NairaToken,
} from "@/lib/naira-deposit";
import { walletAssets } from "@/lib/wallet-assets";
import { getCachedWalletBalances } from "@/lib/wallet-balances";

interface ReceivePageProps {
  searchParams: Promise<{ rail?: string; token?: string }>;
}

export async function generateMetadata({
  searchParams,
}: ReceivePageProps): Promise<Metadata> {
  const { rail } = await searchParams;
  if (rail === "crypto") return { title: "Deposit Crypto" };
  if (rail === "fiat") return { title: "Deposit Naira" };
  return { title: "Add Money" };
}

function normalizeChainKey(network?: string): string | null {
  const n = (network || "").toLowerCase();
  if (n.includes("base")) return "base";
  if (n.includes("solana") || n === "sol") return "solana";
  if (n.includes("ethereum") || n === "eth") return "ethereum";
  if (n.includes("tron") || n === "trx") return "tron";
  if (n.includes("stellar") || n === "xlm") return "stellar";
  return null;
}

/** Fiat or crypto, then the rail's own screen — one route, not three. */
export default async function ReceivePage({ searchParams }: ReceivePageProps) {
  const { rail, token } = await searchParams;

  if (rail === "fiat" || rail === "crypto") {
    const session = await getCachedAuthSession();
    const userId = session?.user?.id;

    if (rail === "crypto") {
      const symbol = token?.toUpperCase();
      if (isNairaToken(symbol)) {
        const [assets, wallet, ngnAccount] = await Promise.all([
          walletAssets(userId),
          userId ? findWalletForUser(userId) : Promise.resolve(null),
          userId
            ? getUserNgnAccount(userId).catch(() => null)
            : Promise.resolve(null),
        ]);
        const tokens = assets.filter((asset) => isNairaToken(asset.symbol));
        const balances = Object.fromEntries(
          NAIRA_TOKENS.map((sym) => [
            sym,
            tokens
              .find((asset) => asset.symbol === sym)
              ?.change.replace(/[^\d.]/g, "") || "0",
          ]),
        ) as Record<NairaToken, string>;

        const nairaAccount: NairaAccountSummary = {
          hasAccount: Boolean(ngnAccount?.accountNumber),
          balance: Number(ngnAccount?.balance ?? 0),
          bankName: ngnAccount?.bankName ?? null,
          accountNumber: ngnAccount?.accountNumber ?? null,
          accountName: ngnAccount?.accountName ?? null,
        };

        const addresses = {
          eth: wallet?.addresses?.eth ?? undefined,
          base: wallet?.addresses?.base ?? undefined,
          sol: wallet?.addresses?.sol ?? undefined,
          xlm: wallet?.addresses?.xlm ?? undefined,
          trx: wallet?.addresses?.trx ?? undefined,
        };

        return (
          <NairaDepositView
            initialToken={symbol}
            addresses={addresses}
            balances={balances}
            nairaAccount={nairaAccount}
            withdrawalsPaused={environment.NGN_WITHDRAWALS_PAUSED}
          />
        );
      }

      const assets = await walletAssets(userId);
      return <AssetPicker assets={assets} mode="crypto" back="/receive" />;
    }

    const symbol = token?.toUpperCase();
    const isTokenDetail = isNairaToken(symbol);

    const [assets, ngnAccount, walletBalances] = await Promise.all([
      isTokenDetail ? Promise.resolve([]) : walletAssets(userId),
      userId ? getUserNgnAccount(userId).catch(() => null) : Promise.resolve(null),
      isTokenDetail && userId
        ? getCachedWalletBalances(userId).catch(() => null)
        : Promise.resolve(null),
    ]);

    const nairaAccount: NairaAccountSummary = {
      hasAccount: Boolean(ngnAccount?.accountNumber),
      balance: Number(ngnAccount?.balance ?? 0),
      bankName: ngnAccount?.bankName ?? null,
      accountNumber: ngnAccount?.accountNumber ?? null,
      accountName: ngnAccount?.accountName ?? null,
    };

    if (!isTokenDetail) {
      const tokens = assets.filter((asset) => isNairaToken(asset.symbol));
      return (
        <AssetPicker
          assets={tokens}
          mode="naira"
          back="/receive"
          nairaAccount={nairaAccount}
        />
      );
    }

    // Build exact per-chain balances keyed by `${chain}:${symbol.toLowerCase()}`
    const chainBalances: Record<string, string> = {};
    for (const item of walletBalances?.tokens ?? []) {
      if (item.isTestnet) continue;
      const sym = item.symbol?.toUpperCase();
      if (!isNairaToken(sym)) continue;
      const chainKey = normalizeChainKey(item.network);
      if (!chainKey) continue;
      const key = `${chainKey}:${sym.toLowerCase()}`;
      const prev = Number(chainBalances[key] || "0") || 0;
      const next = Number(item.balance || "0") || 0;
      chainBalances[key] = String(prev + next);
    }

    return (
      <CryptoToNairaView
        initialToken={symbol}
        chainBalances={chainBalances}
        nairaAccount={nairaAccount}
      />
    );
  }

  return (
    <div className="flex min-h-dvh flex-col px-4.5 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
      <ScreenHeader back="/home" title="Add Money" round />
      <div className="mt-8">
        <ReceiveOptionList />
      </div>
    </div>
  );
}
