"use client";

import { useEffect, useRef, useState } from "react";
import { CardBaubles } from "@/components/festive/card-baubles";
import { SantaHat } from "@/components/festive/santa-hat";
import { AppOpenPromo } from "@/components/home/app-open-promo/app-open-promo";
import { BalancePanel } from "@/components/home/balance-panel";
import { FiatAccounts } from "@/components/home/fiat-accounts";
import { PromoBanner } from "@/components/home/promo-banner";
import { QuickActions } from "@/components/home/quick-actions";
import { TransactionHistory } from "@/components/home/transaction-history";
import { WalletHeader } from "@/components/home/wallet-header";
import { RiseIn } from "@/components/ui/rise-in";
import { unifyTokens } from "@/lib/assets";
import { onBalanceRefresh } from "@/lib/client-events";
import { FESTIVE_GREETINGS, type FestivePhase } from "@/lib/festive-season";
import type { HomePromo } from "@/lib/home-promos";
import { ACCOUNT, type Transaction } from "@/lib/wallet";

// In-memory cache for instant zero-flicker tab returns
const homeMemoryCache: {
  /** Kept with its account, so the next one signed in on this tab never sees it. */
  balance?: { userId?: string; amount: string };
  savingsBalance?: string;
  savingsNgnBalance?: string;
  transactions?: Transaction[];
  kycComplete?: boolean;
} = {};

/** Module-level so the default keeps one identity across renders. */
const SAVINGS_ONLY: HomePromo[] = ["savings"];

/** A dropped connection can leave the streamed balance hanging without an error, so ask again after this. */
const BALANCE_WAIT_MS = 6000;

export interface HomeViewProps {
  userId?: string;
  /** Streamed in once every chain has answered; null when none could be read. */
  initialBalance?: Promise<string | null>;
  initialSavingsBalance?: string;
  initialSavingsNgnBalance?: string;
  initialTransactions?: Transaction[];
  initialKycComplete?: boolean;
  initialHasNgnAccount?: boolean;
  initialNgnBalance?: string | null;
  initialHasUnread?: boolean;
  /** Pop-ups this user qualifies for on app open. */
  promos?: HomePromo[];
  /** Festive phase on the server's clock: the Santa hat, card baubles and a seasonal greeting. The snow comes with the tab bar. */
  festive?: FestivePhase | null;
}

export function HomeView({
  userId,
  initialBalance,
  initialSavingsBalance,
  initialSavingsNgnBalance,
  initialTransactions,
  initialKycComplete,
  initialHasNgnAccount,
  initialNgnBalance,
  initialHasUnread = false,
  promos = SAVINGS_ONLY,
  festive = null,
}: HomeViewProps) {
  /** Null until the first figure lands, so a loading wallet never reads as empty. */
  const [totalBalance, setTotalBalance] = useState<string | null>(() => {
    const last = homeMemoryCache.balance;
    return last && last.userId === userId ? last.amount : null;
  });
  const [savingsBalance, setSavingsBalance] = useState<string>(
    () => initialSavingsBalance ?? homeMemoryCache.savingsBalance ?? "0.00",
  );
  const [savingsNgnBalance, setSavingsNgnBalance] = useState<string>(
    () =>
      initialSavingsNgnBalance ?? homeMemoryCache.savingsNgnBalance ?? "0.00",
  );
  const [transactions, setTransactions] = useState<Transaction[]>(
    () => initialTransactions ?? homeMemoryCache.transactions ?? [],
  );
  const [loadingTransactions, setLoadingTransactions] = useState<boolean>(
    () => !initialTransactions && !homeMemoryCache.transactions,
  );
  const [kycComplete, setKycComplete] = useState<boolean>(
    () => initialKycComplete ?? homeMemoryCache.kycComplete ?? false,
  );
  const [balanceVisible, setBalanceVisible] = useState<boolean>(false);

  const isFirstMount = useRef(true);

  const toggleBalanceVisible = () => {
    setBalanceVisible((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("jumpa_balance_visible", String(next));
      } catch {}
      return next;
    });
  };

  // Restore saved visibility preference from localStorage
  useEffect(() => {
    try {
      const savedVisible = localStorage.getItem("jumpa_balance_visible");
      if (savedVisible !== null) {
        setBalanceVisible(savedVisible === "true");
      }
    } catch {}
  }, []);

  // Update state and memory cache when server props change (e.g. after router navigation)
  useEffect(() => {
    if (initialTransactions) {
      setTransactions(initialTransactions);
      homeMemoryCache.transactions = initialTransactions;
    }
    if (initialKycComplete !== undefined) {
      setKycComplete(initialKycComplete);
      homeMemoryCache.kycComplete = initialKycComplete;
    }
  }, [initialTransactions, initialKycComplete]);

  // Background revalidation and live refresh listener
  useEffect(() => {
    let isMounted = true;
    let lastFetchRef = Date.now();

    async function fetchTransactions() {
      try {
        const res = await fetch("/api/v1/transactions?limit=5", {
          cache: "no-store",
        });
        if (res.ok && isMounted) {
          const data = await res.json();
          if (Array.isArray(data.transactions)) {
            const list = data.transactions.slice(0, 5);
            setTransactions(list);
            homeMemoryCache.transactions = list;
          }
        }
      } catch (err) {
        console.warn("[HomeView] Error fetching transactions:", err);
      } finally {
        if (isMounted) {
          setLoadingTransactions(false);
        }
      }
    }

    function showBalance(amount: string) {
      if (!isMounted) return;
      setTotalBalance(amount);
      homeMemoryCache.balance = { userId, amount };
    }

    /** No figure could be read: keep the one on screen, if there is one. */
    function settleBalance() {
      if (isMounted) setTotalBalance((shown) => shown ?? ACCOUNT.balance);
    }

    async function fetchBalances(forceRefresh = false) {
      try {
        // `fresh` misses any reply Vercy cached before this route sent no-store.
        const res = await fetch(
          `/api/v1/wallet?fields=balance&fresh=1${forceRefresh ? "&refresh=true" : ""}`,
          { cache: "no-store" },
        );
        if (res.ok && isMounted) {
          const json = await res.json();
          const balanceData = json.data;
          if (balanceData.totalUsd) {
            showBalance(balanceData.totalUsd);
            try {
              localStorage.setItem("jumpa_last_balance", balanceData.totalUsd);
            } catch {}
          }
          if (
            balanceData.tokens &&
            Array.isArray(balanceData.tokens) &&
            balanceData.tokens.length > 0
          ) {
            try {
              localStorage.setItem(
                "jumpa_last_assets",
                JSON.stringify(unifyTokens(balanceData.tokens)),
              );
            } catch {}
          }
        }
      } catch (err) {
        console.warn("[HomeView] Error fetching balances:", err);
      } finally {
        settleBalance();
      }
    }

    async function fetchSavings() {
      try {
        const res = await fetch("/api/v1/savings", { cache: "no-store" });
        if (res.ok && isMounted) {
          const data = await res.json();
          const goals: any[] = data.goals || [];

          // Total active savings across USDC goals
          const usdcActive = goals
            .filter((g) => g.currency === "USDC" && !g.closed)
            .reduce((sum, g) => sum + (Number(g.saved) || 0), 0);

          // Total active savings across NGN goals
          const ngnActive = goals
            .filter((g) => g.currency === "NGN" && !g.closed)
            .reduce((sum, g) => sum + (Number(g.saved) || 0), 0);

          const formattedUsdc = usdcActive.toLocaleString("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          });
          const formattedNgn = ngnActive.toLocaleString("en-NG", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          });

          setSavingsBalance(formattedUsdc);
          setSavingsNgnBalance(formattedNgn);
          homeMemoryCache.savingsBalance = formattedUsdc;
          homeMemoryCache.savingsNgnBalance = formattedNgn;
        }
      } catch (err) {
        console.warn("[HomeView] Error fetching savings balance:", err);
      }
    }

    // The server prop can be a prefetched snapshot from before verification finished, so check
    // until it reads complete; this call also settles a pending verification with the provider.
    async function fetchKycStatus() {
      if (homeMemoryCache.kycComplete) return;
      try {
        const res = await fetch("/api/v1/kyc", { cache: "no-store" });
        if (res.ok && isMounted) {
          const data = await res.json();
          const isDone = Boolean(
            data?.isCompleted ||
              data?.status === "approved" ||
              data?.status === "verified",
          );
          setKycComplete(isDone);
          homeMemoryCache.kycComplete = isDone;
        }
      } catch (err) {
        console.warn("[HomeView] Error fetching KYC status:", err);
      }
    }

    const hasInitialTx = initialTransactions !== undefined;
    const hasInitialSavings = initialSavingsBalance !== undefined;
    const hasInitialKyc = initialKycComplete !== undefined;

    if (!hasInitialTx) {
      fetchTransactions();
    }
    let askAgain: ReturnType<typeof setTimeout> | undefined;
    if (initialBalance) {
      askAgain = setTimeout(() => fetchBalances(false), BALANCE_WAIT_MS);
      // Nothing may chain off this: a streamed promise's `then` returns undefined.
      initialBalance.then(
        (amount) => {
          clearTimeout(askAgain);
          if (amount) showBalance(amount);
          else settleBalance();
        },
        () => {
          clearTimeout(askAgain);
          fetchBalances(false);
        },
      );
    } else {
      fetchBalances(false);
    }
    if (!hasInitialSavings) {
      fetchSavings();
    }
    if (!hasInitialKyc && !initialKycComplete) {
      fetchKycStatus();
    }

    // Subscribe to balance refresh events triggered upon transaction completion
    const unsub = onBalanceRefresh(() => {
      homeMemoryCache.balance = undefined;
      homeMemoryCache.savingsBalance = undefined;
      homeMemoryCache.savingsNgnBalance = undefined;
      fetchBalances(true);
      fetchSavings();
      fetchTransactions();
    });

    // Revalidate on tab focus or visibility change (e.g. user returns to app)
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        const now = Date.now();
        if (now - lastFetchRef > 8000) {
          lastFetchRef = now;
          fetchBalances(false);
          fetchSavings();
          fetchTransactions();
          fetchKycStatus();
        }
      }
    };

    window.addEventListener("focus", handleVisibility);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      isMounted = false;
      clearTimeout(askAgain);
      unsub();
      window.removeEventListener("focus", handleVisibility);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [
    userId,
    initialBalance,
    initialSavingsBalance,
    initialSavingsNgnBalance,
    initialTransactions,
    initialKycComplete,
  ]);

  return (
    <main className="flex flex-col px-4.5 pt-[calc(env(safe-area-inset-top)+1rem)] pb-6">
      <WalletHeader
        initialHasUnread={initialHasUnread}
        kycVerified={kycComplete}
        greeting={festive ? FESTIVE_GREETINGS[festive] : undefined}
        avatarDecor={festive ? <SantaHat /> : null}
      />

      <div className="mt-3.75">
        <BalancePanel
          balance={totalBalance}
          savingsBalance={savingsBalance}
          savingsNgnBalance={savingsNgnBalance}
          visible={balanceVisible}
          onToggleVisible={toggleBalanceVisible}
          decor={festive ? <CardBaubles /> : null}
        />
      </div>

      {/* Sections land one after another, top to bottom. */}
      <RiseIn index={0} className="mt-5.5">
        <FiatAccounts
          variant="home"
          moreAccounts
          balanceVisible={balanceVisible}
          initialHasNgnAccount={initialHasNgnAccount}
          initialNgnBalance={initialNgnBalance}
          initialKycComplete={kycComplete}
        />
      </RiseIn>
      <RiseIn index={1} className="mt-1.25">
        <PromoBanner />
      </RiseIn>
      <RiseIn index={2} className="mt-1.5">
        <QuickActions />
      </RiseIn>
      <RiseIn index={3} className="mt-5.25">
        <TransactionHistory
          transactions={transactions}
          loading={loadingTransactions}
        />
      </RiseIn>
      <AppOpenPromo promos={promos} />
    </main>
  );
}
