import type { ReceiptRow } from "@/lib/receipt";

/** What may be typed as the amount, and what holds Continue back. */
export type AmountLimits = {
  decimals: number;
  /** The most that can be sent; undefined leaves the check to the server. */
  max?: number;
  /** Balance as printed, for the message when the amount is over it. */
  available: string;
  /** Replaces that message, e.g. when a fee is held back from the balance. */
  lowBalanceError?: string;
  /** Holds Continue back with this message, e.g. while the rate is on its way. */
  blocked?: string;
  /** Called when Continue is held back, so the flow can retry what it waits on. */
  onBlocked?: () => void;
};

/** Every figure the send sheet prints. The bank and crypto flows each work out their own. */
export type SendQuote = AmountLimits & {
  /** What the money leaves, e.g. "Naira wallet". */
  source: string;
  /** Its balance as printed; null until it is in. */
  balance: string | null;
  /** The same figure beside `source`, without the ticker that already names. */
  held: string | null;
  /** Worth and fee, under the amount. */
  note: string;
  /** Rows the sender checks before the PIN. */
  review: ReceiptRow[];
};
