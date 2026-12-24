/**
 * How one language says what the chat route needs to spot before the agent runs:
 * a money movement, a lookup, a bare "yes" to a pending card, or a change request.
 */
export interface IntentPatterns {
  /** Balance, portfolio, history: answered by a lookup tool. */
  lookup: RegExp;
  /** Send, swap, buy, cash out: needs a tool when an amount or bank comes with it. */
  transactional: RegExp;
  /** The generic word for a bank, next to the bank names every language shares. */
  bank: RegExp;
  /** The whole message is a yes. */
  affirmative: RegExp;
  /** The message opens with a yes. */
  affirmativeLead: RegExp;
  /** Words that turn a yes into a change request. */
  modifying: RegExp;
  /** Mid cash-out, asks to be paid into a different account. */
  changePayoutAccount: RegExp;
}
