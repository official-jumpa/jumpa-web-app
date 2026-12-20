import type { ChooserOption } from "@/components/transfer/chooser-sheet";
import { BankIcon } from "@/components/ui/icons/bank";
import { CoinFrontIcon } from "@/components/ui/icons/coin-front";

export type ReceiveOptionId = "fiat" | "crypto";

export type ReceiveOption = ChooserOption & { id: ReceiveOptionId };

/** The two ways money comes in. */
export const RECEIVE_OPTIONS: ReceiveOption[] = [
  {
    id: "fiat",
    Icon: BankIcon,
    title: "Naira",
    caption: "Bank transfer to your account",
    href: "/receive?rail=fiat",
  },
  {
    id: "crypto",
    Icon: CoinFrontIcon,
    title: "Crypto",
    caption: "USDC or USDT, Stellar, Solana, Base",
    href: "/receive?rail=crypto",
  },
];

/** Row shell for the receipt sheet's picker. The picked mark is an inset
 *  ring rather than a border, so selecting costs no layout. */
export const RECEIVE_ROW =
  "tap flex w-full items-center justify-between gap-2 rounded-lg px-3 py-4 active:scale-[0.99]";
export const RECEIVE_ROW_RESTING = "bg-jumpa-neutral-50";
export const RECEIVE_ROW_PICKED =
  "bg-jumpa-primary-100 inset-ring-1 inset-ring-jumpa-primary-600";
