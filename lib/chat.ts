/** Chat types and data structures for Jumpa Assistant. */
import type { ChatAttachment } from "@/lib/chat-attachments";
import type { CashOutCardFees } from "@/lib/offramp-quote";

/** Muted lead-in followed by an emphasised value, e.g. "Fee **0.3 XLM**". */
export type Stat = {
  lead?: string;
  value: string;
  badge?: string;
  chain?: string;
  /** ISO instant. When set, the value is rendered on the viewer's clock, not the server's UTC one. */
  at?: string;
};

/** "09:11 AM" — the receipt's time, in whatever zone it is formatted in. */
export function formatClock(date: Date | string): string {
  return new Date(date).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Cards that carry a Confirm button and move money once the PIN is entered. */
const CONFIRMABLE_CARDS = new Set(["quote", "bridge", "transfer", "offramp"]);

/** A transaction card still waiting for the user's PIN. Receipts and deposit cards never are. */
export function isAwaitingConfirmation(message: {
  isTransaction?: boolean;
  status?: string;
  cardType?: string;
}): boolean {
  return (
    Boolean(message.isTransaction) &&
    message.status === "pending" &&
    CONFIRMABLE_CARDS.has(message.cardType ?? "")
  );
}

/** Stored title of a chat until its first message names it; shown in the chat's language. */
export const DEFAULT_CHAT_TITLE = "New Chat";

/** Answer to a confirm for a card that already ran; lib/errors.ts maps it to its own copy. */
export const ALREADY_SUBMITTED = "This transaction was already submitted.";

/** White row inside a card: caption above a value, with an optional badge. */
export type CardRow = {
  caption: string;
  value: string;
  badge?: string;
  /** Names the chain the asset sits on — the badge reads "USDC on <mark>". */
  chain?: string;
};

/** Pill opposite a card title. `done` is lime, `pending` purple, `failed` red. */
export type CardStatus = {
  label: string;
  tone?: "pending" | "done" | "failed";
};

export type QuoteCard = {
  title: string;
  status: Stat;
  pay: CardRow;
  receive: CardRow;
  stats: [Stat, Stat];
};

export type ReceiptCard = {
  title: string;
  status: string;
  balance: CardRow;
  /** Open-ended: a settled transfer sends to/network/fee/hash, a swap only two. */
  stats: Stat[];
  explorerUrl?: string;
  txHash?: string;
};

/** One asset the user can pay with; the selected one is outlined in the design. */
export type AssetOption = {
  symbol: string;
  balance: string;
  amount: string;
  selected?: boolean;
};

/** Cross-chain move: a swap quote whose two sides name different chains. */
export type BridgeCard = {
  title: string;
  status: Stat;
  pay: CardRow;
  receive: CardRow;
  stats: Stat[];
};

export type TransferCard = {
  contact: { name: string; handle: string; avatar?: string };
  amount: CardRow;
  prompt: string;
  options: AssetOption[];
  /** Optional alternate-route button inside the card (e.g. "Pay from another bank"). */
  secondaryAction?: { label: string; reply: string };
};

/** Bank block: label/value lines above the account number and its action. */
export type BankDetails = {
  lines: { label: string; value: string }[];
  field: CardRow;
  /** Copy / View details / Confirm / Change — the design varies it per screen. */
  action?: { label: string; kind?: "copy" | "reply"; reply?: string };
};

export type OnrampCard = {
  title: string;
  fiatAmount: string;
  fiatCurrency: string;
  cryptoAmount: string;
  cryptoToken: string;
  accountName: string;
  accountNumber: string;
  bankName: string;
  /** Switch / other provider transaction reference */
  reference: string;
  /** Switch / other provider asset string e.g. "base:usdc" */
  asset?: string;
  /** Notes from Switch / other provider (e.g. "Use exact amount") */
  notes?: string[];
  status: string;
};

export type OfframpCard = {
  title: string;
  cryptoAmount: string;
  cryptoToken: string;
  fiatAmount: string;
  fiatCurrency: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  /** Switch / other provider deposit address — crypto wallet to send the asset to */
  depositAddress?: string;
  /** Switch / other provider asset string e.g. "base:usdc" */
  asset?: string;
  /** Switch / other provider transaction reference */
  reference?: string;
  status: string;
  /** Fees in the token, shown under the bank; absent when there are none. */
  fees?: CashOutCardFees;
};

/**
 * One row in a chooser. Picking it answers the agent, so `reply` is what gets
 * sent back; it falls back to the label.
 */
export type ChatOption = {
  id?: string;
  label: string;
  description?: string;
  /** Right-aligned figure, e.g. a balance on the cash-out chooser. */
  amount?: string;
  /** Named glyph from the icon set — see OPTION_ICONS. */
  icon?: string;
  /** Image URL for asset / chain logo, e.g. /coins/xlm.webp */
  logo?: string;
  reply?: string;
  selected?: boolean;
  /**
   * A "Custom" row: opens an inline field in place of the row so the user can
   * type their own value, which is then sent as the reply.
   */
  custom?: boolean;
  placeholder?: string;
};

export type OptionsCard = { options: ChatOption[] };

/**
 * One savings plan offered in the transcript, in the terms the savings screens
 * already use: how far along it is and how long is left. A plan's figures are a
 * pair, so they get their own line rather than sitting opposite the name.
 */
export type ChatPlan = {
  id?: string;
  name: string;
  /** "Locked", "Target" or "Circle" — the pill opposite the name. */
  kind?: string;
  /** What the plan is for, e.g. "Transportation". */
  category?: string;
  saved: string;
  target?: string;
  /** 0-100, driving the progress bar. */
  percent?: number;
  /** Time or state under the bar, e.g. "60 days left". */
  term?: string;
  reply?: string;
};

/** The user's plans, with any chooser rows the flow adds under them. */
export type PlansCard = { plans: ChatPlan[]; options?: ChatOption[] };

/** Contact chooser: avatar, name and one meta line with an optional bold tail. */
export type ChatContact = {
  id?: string;
  name: string;
  meta: string;
  metaStrong?: string;
  avatar?: string;
  reply?: string;
};

export type ContactsCard = { contacts: ChatContact[] };

/** Saved payout account, plus the rows that offer an alternative. */
export type AccountsCard = {
  title: string;
  account: BankDetails;
  options?: ChatOption[];
};

export type ChatItem =
  | { kind: "text"; text: string; paragraph?: boolean; reveal?: boolean }
  | { kind: "attachments"; items: ChatAttachment[]; transcript?: string }
  | { kind: "quote"; card: QuoteCard; isEditable?: boolean }
  | { kind: "bridge"; card: BridgeCard }
  | { kind: "receipt"; card: ReceiptCard }
  | { kind: "transfer"; card: TransferCard }
  | { kind: "onramp"; card: OnrampCard }
  | { kind: "offramp"; card: OfframpCard }
  /**
   * A chooser. `answer` is the reply it already got, which is what lets a
   * reload light the row that was picked — see lib/chat-answer.
   */
  | { kind: "options"; card: OptionsCard; answer?: string }
  | { kind: "plans"; card: PlansCard; answer?: string }
  | { kind: "contacts"; card: ContactsCard; answer?: string }
  | { kind: "accounts"; card: AccountsCard; answer?: string }
  | { kind: "sep24"; card: any }
  /** Cancel / Confirm pair. Confirm is what raises the PIN sheet. */
  | { kind: "actions"; confirmLabel?: string; cancelLabel?: string | false }
  /** A card the host draws itself, through Transcript's `renderSlot`. */
  | { kind: "slot"; id: string };

/** Consecutive agent replies share one avatar, so the transcript is a list of groups. */
export type ChatEntry =
  | { id: string; kind: "day"; label: string }
  | { id: string; kind: "group"; role: "user" | "agent"; items: ChatItem[] };
