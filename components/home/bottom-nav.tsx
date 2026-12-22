"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Snowfall } from "@/components/festive/snowfall";
import { CircleUserIcon } from "@/components/ui/icons/circle-user";
import { CircleUserSolidIcon } from "@/components/ui/icons/circle-user-solid";
import { CreditCardNavIcon } from "@/components/ui/icons/credit-card-nav";
import { CreditCardNavSolidIcon } from "@/components/ui/icons/credit-card-nav-solid";
import { HouseLineIcon } from "@/components/ui/icons/house-line";
import { HouseLineOutlineIcon } from "@/components/ui/icons/house-line-outline";
import { ReceiptAltIcon } from "@/components/ui/icons/receipt-alt";
import { ReceiptAltSolidIcon } from "@/components/ui/icons/receipt-alt-solid";
import { type NavTab, TabBar } from "./tab-bar";

/** The app's tabs by name; the Nimiq mini app reuses them with its own hrefs. */
export const APP_TABS = {
  home: {
    label: "Home",
    width: "w-13.25",
    href: "/home",
    Icon: HouseLineOutlineIcon,
    ActiveIcon: HouseLineIcon,
  },
  cards: {
    label: "Cards",
    width: "w-13.25",
    href: "/cards",
    Icon: CreditCardNavIcon,
    ActiveIcon: CreditCardNavSolidIcon,
    soon: true,
  },
  txn: {
    label: "Txn",
    width: "w-9.75",
    href: "/transactions",
    Icon: ReceiptAltIcon,
    ActiveIcon: ReceiptAltSolidIcon,
  },
  me: {
    label: "Me",
    width: "w-12.25",
    href: "/profile",
    Icon: CircleUserIcon,
    ActiveIcon: CircleUserSolidIcon,
  },
} satisfies Record<string, NavTab>;

const TABS: NavTab[] = [
  APP_TABS.home,
  APP_TABS.cards,
  APP_TABS.txn,
  APP_TABS.me,
];

/** The app's tab bar, shown on the tab roots only, with the festive snow behind them. */
export function BottomNav() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Only render on primary tab roots, not inside modal-like subflows (e.g. chat, tx-detail, notifications).
  const isTabRoute =
    pathname === "/home" ||
    (pathname === "/transactions" &&
      !searchParams?.get("id") &&
      !searchParams?.get("statement")) ||
    (pathname === "/profile" && !searchParams?.get("view"));

  if (!isTabRoute) {
    return null;
  }

  return (
    <>
      {/* Same spot on every tab, so the snow carries on across tab switches. */}
      <Snowfall />
      <TabBar tabs={TABS} current={pathname} chatHref="/home/chat" />
    </>
  );
}
