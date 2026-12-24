import type { IntentPatterns } from "./types";

export const en: IntentPatterns = {
  lookup:
    /\b(balance|balances|portfolio|holdings|net worth|history|naira\s*(account|acct))\b/i,
  transactional:
    /\b(send|transfer|pay|swap|convert|trade|exchange|buy|deposit|withdraw|onramp|offramp|cash\s*out)\b/i,
  bank: /\bbank\b/i,
  affirmative:
    /^(yes|yeah|yep|confirm|approved|proceed|send it|ok|okay)[.!]?$/i,
  affirmativeLead:
    /^(yes|yeah|yep|confirm|approved|proceed|send it|ok|okay)\b/i,
  modifying:
    /\b(add|change|modify|fee|fees|top|account|bank|instead|different|regenerate|redo|update)\b/i,
  changePayoutAccount:
    /\b(change|different|another|new|switch)\b.*\b(bank|account|destination|recipient)\b/i,
};
