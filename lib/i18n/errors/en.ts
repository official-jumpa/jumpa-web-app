import type { ErrorSubject } from "@/lib/errors";

/**
 * Plain copy for failed transactions, picked by lib/errors.ts from the raw
 * English error text. Every message says whether the money is still there.
 */
export const en = {
  offline: {
    title: "You're offline",
    message:
      "We couldn't reach Jumpa. Check your connection and try again. Nothing left your wallet.",
  },
  unavailable: {
    title: "Jumpa is busy",
    message:
      "Our provider didn't respond just now. Nothing left your wallet. Please try again in a few minutes.",
  },
  session: {
    title: "Session expired",
    message: "Sign in again to carry on. Nothing left your wallet.",
  },
  unknown: {
    title: "That didn't go through",
    message:
      "Something went wrong on our side and the transaction was not completed. Nothing left your wallet.",
  },
  alreadySubmitted: {
    title: "Already submitted",
    message:
      "This was already submitted, so it wasn't sent again. Check Transactions for its status.",
  },
  savingsNotReady: {
    title: "Savings isn't ready yet",
    message:
      "This savings product isn't switched on for your account. Nothing left your wallet.",
  },
  pinLocked: {
    title: "Too many PIN attempts",
    message:
      "This wallet locks for a few minutes after five incorrect PINs. Nothing left your wallet.",
  },
  walletNotFound: {
    title: "We couldn't find your wallet",
    message:
      "This wallet isn't available right now. Sign in again to carry on. Nothing left your wallet.",
  },
  walletLocked: {
    title: "We couldn't unlock your wallet",
    message:
      "Your PIN didn't unlock the wallet. Check it and try again. Nothing left your wallet.",
  },
  insufficient: {
    title: "Insufficient balance",
    message: (subject: ErrorSubject) =>
      `Your wallet doesn't hold enough for this ${subject}. Add funds or lower the amount, then try again.`,
  },
  inactive: {
    title: "That account isn't active yet",
    message:
      "A Stellar account needs a small starting balance before it can send or receive. Fund it, then try again.",
  },
  noTrust: {
    title: "That asset isn't accepted yet",
    message:
      "The account has no trustline for this asset, so it cannot hold it. Nothing left your wallet.",
  },
  staleQuote: {
    title: "The price moved",
    message: (subject: ErrorSubject) =>
      `Your quote is no longer valid, so the ${subject} was not completed. Nothing left your wallet. Get a fresh quote and try again.`,
  },
  notFound: {
    title: "We couldn't find that",
    message:
      "It is no longer available. Go back and pick it again. Nothing left your wallet.",
  },
  gasSponsorUnavailable: {
    title: "Gasless fees unavailable",
    message:
      "Gasless network fees are temporarily unavailable. Nothing left your wallet. Please try again later or add a small amount of native gas to cover the fee.",
  },
};

export type ErrorsText = typeof en;
