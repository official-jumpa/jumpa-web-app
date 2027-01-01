import { ERRORS_TEXT, type ErrorsText } from "@/lib/i18n/errors";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";

/**
 * Failures reach the UI as raw provider strings — the vault client throws
 * `[DeFindex POST /vault/deposit] Failed (403): Forbidden`, Horizon answers
 * with `op_underfunded`, fetch throws "Load failed". None of that means
 * anything to the person who just entered their PIN, so it is mapped to plain
 * copy here and the raw text goes to the console for whoever is debugging.
 *
 * Every message says the money is still in the wallet — that is the first
 * thing anyone wants to know after a failed transaction.
 */

export type FriendlyError = {
  title: string;
  message: string;
  /** False when trying again cannot help — a missing config, a dead account. */
  retry: boolean;
};

/** What the user was doing, so the copy can name it. */
export type ErrorSubject =
  | "transaction"
  | "transfer"
  | "swap"
  | "deposit"
  | "withdrawal";

// Copy lives in lib/i18n/errors; these fix only whether a retry can help.
const OFFLINE = (t: ErrorsText): FriendlyError => ({
  ...t.offline,
  retry: true,
});

const UNAVAILABLE = (t: ErrorsText): FriendlyError => ({
  ...t.unavailable,
  retry: true,
});

const SESSION = (t: ErrorsText): FriendlyError => ({
  ...t.session,
  retry: false,
});

const UNKNOWN = (t: ErrorsText): FriendlyError => ({
  ...t.unknown,
  retry: true,
});

/** A fetch that never reached us — the browser's own wording, per engine. */
const OFFLINE_PHRASES = ["failed to fetch", "networkerror", "load failed"];

/** Platform gas abstraction / sponsorship is temporarily out of native gas. */
const GAS_SPONSOR_UNAVAILABLE = [
  "gasless network fees",
  "gas abstraction is temporarily unavailable",
  "gas sponsorship is temporarily unavailable",
  "gas sponsorship is currently unavailable",
  "network fee cover is unavailable",
];

/**
 * Underfunded, in every wording it can arrive in: our own guard, Horizon's
 * result codes, and the vault rejecting the transfer it was asked to build.
 */
const UNDERFUNDED = [
  "insufficient",
  "not enough",
  "underfunded",
  "op_underfunded",
  "tx_insufficient_balance",
  "op_low_reserve",
  "balance is too low",
  "resulting balance",
  "allowed range",
  "error(contract, #10)",
  "contract, #10",
  "insufficient balance",
];

/** No trustline — the account cannot hold the asset at all yet. */
const NO_TRUST = [
  "op_no_trust",
  "no_trust",
  "trustline",
  "does not trust",
  "error(contract, #13)",
  "contract, #13",
];

/** The account does not exist on the ledger, or the destination does not. */
const INACTIVE = [
  "not activated",
  "op_no_destination",
  "not found on ledger",
  "minimum reserve",
];

/** The price we quoted is no longer the price on offer. */
const STALE_QUOTE = [
  "slippage",
  "quote expired",
  "price moved",
  "tx_too_late",
  "deadline",
];

/** Provider-speak, never shown even when it reads like a sentence. */
const MACHINE = ["status code", "failed (", "http", "econn", "fetch", "["];

const has = (text: string, needle: string) => text.includes(needle);
const any = (text: string, list: string[]) =>
  list.some((phrase) => has(text, phrase));

/**
 * Our own API routes write sentences for the user ("Your Stellar testnet
 * account is not activated…"); providers write tags and result codes. Showing
 * the first is always better than any copy we could substitute for it.
 */
function readsAsCopy(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    text.length > 24 &&
    /^[A-Z]/.test(text) &&
    /[.!]$/.test(text) &&
    !/\b[a-z]+_[a-z]+\b/.test(lower) &&
    !any(lower, MACHINE)
  );
}

/** The message off whatever a `catch` was handed, without reaching for `any`. */
export function errorMessage(err: unknown): string | undefined {
  if (err instanceof Error) return err.message;
  return typeof err === "string" ? err : undefined;
}

export function friendlyError(
  raw?: string | null,
  subject: ErrorSubject = "transaction",
  /** Language of the returned copy; matching always reads the raw English text. */
  locale: Locale = DEFAULT_LOCALE,
): FriendlyError {
  const t = ERRORS_TEXT[locale];
  const text = (raw ?? "").trim();
  if (text) console.error("[jumpa]", text);
  if (!text) return UNKNOWN(t);

  const lower = text.toLowerCase();

  if (any(lower, OFFLINE_PHRASES)) return OFFLINE(t);

  // The card already ran once; the server refused to send it again.
  if (has(lower, "already submitted")) {
    return {
      title: t.alreadySubmitted.title,
      message: t.alreadySubmitted.message,
      retry: false,
    };
  }

  if (has(lower, "vault address not configured")) {
    return {
      title: t.savingsNotReady.title,
      message: t.savingsNotReady.message,
      retry: false,
    };
  }

  // Five wrong PINs locks the wallet for 15 minutes. That is not a mistyped
  // PIN, and the server sentence carries the time left, so it is shown as-is.
  if (has(lower, "pin attempts") || has(lower, "wallet is locked")) {
    return {
      title: t.pinLocked.title,
      message: readsAsCopy(text) ? text : t.pinLocked.message,
      retry: false,
    };
  }

  if (has(lower, "unauthorized") || has(lower, "session expired")) {
    return SESSION(t);
  }

  if (has(lower, "wallet not found") || has(lower, "no wallet found")) {
    return {
      title: t.walletNotFound.title,
      message: t.walletNotFound.message,
      retry: false,
    };
  }

  if (has(lower, "decrypt wallet") || has(lower, "decrypt")) {
    return {
      title: t.walletLocked.title,
      message: t.walletLocked.message,
      retry: true,
    };
  }

  // Checked before UNDERFUNDED so a platform sponsor shortage is never blamed on the user's balance.
  if (any(lower, GAS_SPONSOR_UNAVAILABLE)) {
    return {
      title: t.gasSponsorUnavailable.title,
      message:
        locale === DEFAULT_LOCALE && readsAsCopy(text)
          ? text
          : t.gasSponsorUnavailable.message,
      retry: true,
    };
  }

  // Checked before the generic buckets: a 403 from a provider on an
  // underfunded deposit would otherwise land in "Jumpa is busy" and say
  // nothing the user can act on.
  if (any(lower, UNDERFUNDED)) {
    return {
      title: t.insufficient.title,
      message: readsAsCopy(text) ? text : t.insufficient.message(subject),
      retry: false,
    };
  }

  if (any(lower, INACTIVE)) {
    return {
      title: t.inactive.title,
      message: readsAsCopy(text) ? text : t.inactive.message,
      retry: false,
    };
  }

  if (any(lower, NO_TRUST)) {
    return {
      title: t.noTrust.title,
      message: readsAsCopy(text) ? text : t.noTrust.message,
      retry: false,
    };
  }

  if (any(lower, STALE_QUOTE)) {
    return {
      title: t.staleQuote.title,
      message: t.staleQuote.message(subject),
      retry: true,
    };
  }

  if (has(lower, "not found")) {
    return {
      title: t.notFound.title,
      message: t.notFound.message,
      retry: false,
    };
  }

  // Anything a provider client threw, whatever the status on it.
  if (has(text, "DeFindex") || has(lower, "broadcast failed")) {
    return UNAVAILABLE(t);
  }

  const status = Number(/\((\d{3})\)/.exec(text)?.[1]);
  if (status >= 500) return UNAVAILABLE(t);
  if (status === 401 || status === 403) return SESSION(t);

  // Last resort: a sentence the server already wrote beats our generic copy.
  if (readsAsCopy(text)) {
    return { title: t.unknown.title, message: text, retry: false };
  }

  return UNKNOWN(t);
}
