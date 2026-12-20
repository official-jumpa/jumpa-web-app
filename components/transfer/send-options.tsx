import type { ChooserOption } from "@/components/transfer/chooser-sheet";
import { BankIcon } from "@/components/ui/icons/bank";
import { UsersIcon } from "@/components/ui/icons/users";
import { WalletArrowRightIcon } from "@/components/ui/icons/wallet-arrow-right";

export type SendOption = ChooserOption;

/**
 * The ways out of the wallet. Scanning is the address field's own action on
 * `/send/wallet`, so there is no QR row.
 */
export const SEND_OPTIONS: SendOption[] = [
  {
    id: "address",
    Icon: WalletArrowRightIcon,
    title: "Wallet address",
    caption: "Stellar, Solana, Base, Ethereum",
    href: "/send/wallet",
  },
  {
    id: "bank",
    Icon: BankIcon,
    title: "Bank account",
    caption: "Send directly to a bank",
    href: "/send/bank",
  },
  {
    id: "jumpa",
    Icon: UsersIcon,
    title: "Jumpa user",
    caption: "Email or Jumpa tag",
    href: "/send/jumpa",
  },
];
