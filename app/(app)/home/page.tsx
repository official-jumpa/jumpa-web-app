import type { Metadata } from "next";
import { HomeView } from "@/components/home/home-view";
import { getCachedAuthSession } from "@/lib/functions/permissionFunctions";
import {
  queryUserTransactions,
  formatDbTransaction,
} from "@/lib/functions/transactionFunctions";
import { getKycRecordByUserId } from "@/lib/functions/kycFunctions";
import { getUserNotifications } from "@/lib/functions/notificationFunctions";
import { getCachedWalletBalances } from "@/lib/wallet-balances";
import { getUserNgnAccount } from "@/lib/functions/ngnFunctions";
import {
  getUserActiveUsdcSavings,
  getUserActiveNgnSavings,
} from "@/lib/functions/savingsFunctions";
import type { Transaction } from "@/lib/wallet";
import { getHomePromos, type HomePromo } from "@/lib/home-promos";
import { festivePhase } from "@/lib/festive-season";

export const metadata: Metadata = {
  title: "Home",
};

export default async function HomePage() {
  const session = await getCachedAuthSession();
  const userId = session?.user?.id;

  let initialSavingsBalance = "0.00";
  let initialSavingsNgnBalance = "0.00";
  let initialTransactions: Transaction[] = [];
  let initialKycComplete = false;
  let initialHasNgnAccount = false;
  let initialNgnBalance: string | null = null;
  let initialHasUnread = false;
  let promos: HomePromo[] = ["savings"];

  // The only read that leaves our own database. It streams in behind the
  // screen, so a slow chain never holds the rest of Home back.
  const initialBalance = userId
    ? getCachedWalletBalances(userId).then(
        (balances) => balances?.totalUsd ?? null,
        (err) => {
          console.warn("[HomePage SSR] Balances unavailable:", err);
          return null;
        },
      )
    : undefined;

  if (userId) {
    try {
    // One KYC read feeds both the KYC badge and the promo eligibility check.
    const kycPromise = getKycRecordByUserId(userId);
    const [
      savingsUsdcResult,
      savingsNgnResult,
      txResult,
      kycResult,
      ngnResult,
      notificationsResult,
      promosResult,
    ] = await Promise.allSettled([
      getUserActiveUsdcSavings(userId),
      getUserActiveNgnSavings(userId),
      queryUserTransactions({ userId, limit: 5 }),
      kycPromise,
      getUserNgnAccount(userId),
      getUserNotifications(userId, { unreadOnly: true, limit: 1 }),
      kycPromise.then((kyc) => getHomePromos(userId, kyc)),
    ]);

    if (savingsUsdcResult.status === "fulfilled" && typeof savingsUsdcResult.value === "number") {
      initialSavingsBalance = savingsUsdcResult.value.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    }

    if (savingsNgnResult.status === "fulfilled" && typeof savingsNgnResult.value === "number") {
      initialSavingsNgnBalance = savingsNgnResult.value.toLocaleString("en-NG", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    }

    if (txResult.status === "fulfilled" && txResult.value?.transactions) {
      initialTransactions = txResult.value.transactions.map(formatDbTransaction);
    }

    if (kycResult.status === "fulfilled" && kycResult.value) {
      const kyc = kycResult.value;
      initialKycComplete = Boolean(
        kyc.isCompleted ||
          kyc.status === "approved" ||
          kyc.status === "verified" ||
          kyc.stage === "completed",
      );
    }

    if (ngnResult.status === "fulfilled" && ngnResult.value) {
      initialHasNgnAccount = true;
      const rawBal = Number(ngnResult.value.balance ?? 0);
      initialNgnBalance = `₦${rawBal.toLocaleString("en-NG", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    }

    if (notificationsResult.status === "fulfilled" && notificationsResult.value) {
      const notifData = notificationsResult.value;
      const unreadCount =
        (notifData.tabCounts?.transactions || 0) +
        (notifData.tabCounts?.activities || 0);
      initialHasUnread = unreadCount > 0 || (notifData.notifications?.length ?? 0) > 0;
    }

    if (promosResult.status === "fulfilled") {
      promos = promosResult.value;
    }
    } catch (err) {
      console.warn("[HomePage SSR] Prefetch fallback:", err);
    }
  }

  return (
    <HomeView
      userId={userId}
      initialBalance={initialBalance}
      initialSavingsBalance={initialSavingsBalance}
      initialSavingsNgnBalance={initialSavingsNgnBalance}
      initialTransactions={initialTransactions}
      initialKycComplete={initialKycComplete}
      initialHasNgnAccount={initialHasNgnAccount}
      initialNgnBalance={initialNgnBalance}
      initialHasUnread={initialHasUnread}
      promos={promos}
      festive={festivePhase(new Date())}
    />
  );
}
