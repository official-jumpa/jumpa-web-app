import { ONRAMP_FAILED_MESSAGE } from "@/lib/naira-deposit";

/**
 * Fixed text on the chat cards. Text inside card data comes from the server and
 * is translated there; this holds only what the card components write themselves.
 */
export const en = {
  common: {
    youPay: "YOU PAY",
    youReceive: "YOU RECEIVE",
    calculating: "Calculating…",
    confirm: "Confirm",
    cancel: "Cancel",
    copy: "Copy",
    copied: "Copied",
    /** Between an asset and its chain mark: "USDC on <mark>". */
    on: "on",
    network: "Network",
  },
  status: {
    awaitingTransfer: "Awaiting transfer",
    delivering: "Delivering",
    completed: "Completed",
    successful: "Successful",
    failed: "Failed",
    error: "Error",
    cancelled: "Cancelled",
    ready: "Ready",
  },
  bank: {
    bankName: "Bank Name",
    accountName: "Account Name",
    account: "ACCOUNT",
    accountNumber: "ACCOUNT NUMBER",
  },
  reference: {
    label: "Payment Reference:",
    copyHint: "Click to copy full reference",
    copied: "Copied!",
  },
  options: {
    sendThis: (what: string) => `Send this ${what.toLowerCase()}`,
  },
  quote: {
    title: "Swap",
    swapDirection: "Swap direction",
    rate: "Rate ",
    fee: "Fee ",
  },
  bridge: {
    title: "Bridge",
  },
  receipt: {
    title: "Transaction Receipt",
    status: "STATUS",
    verify: "Verify on Explorer",
  },
  transfer: {
    recipient: "Recipient",
    amount: "AMOUNT",
    balance: "Balance -",
  },
  accounts: {
    title: "Account Details",
  },
  onramp: {
    title: "Buy Crypto/Deposit",
    received: "Transfer received. Sending your tokens across now…",
    notSeenYet:
      "We haven't seen your transfer yet — it can take a minute to show up. We'll keep checking.",
    verifyFailed: "Could not verify payment. Try again.",
    networkError: "Network error checking status. Please try again.",
    failed: ONRAMP_FAILED_MESSAGE,
    bankError: "Could not load bank details. Please try again.",
    checking: "Checking…",
    refresh: "Refresh status",
    sent: "I've sent the money",
  },
  offramp: {
    title: "Withdrawal/Cashout",
    cancelled: "This withdrawal has been cancelled.",
    failed: "Could not process withdrawal. Please try again.",
    change: "Change",
    /** Sent as the user's reply when they tap Change. */
    changeReply: "Change destination bank account",
    serviceFee: "Service fee",
    networkFee: "Network fee",
    totalFromBalance: "Total from balance",
    fees: "Fees",
    feesFromAmount: "Taken from this amount",
  },
  sep24: {
    withdrawTitle: "Partner Withdrawal",
    depositTitle: "Partner Deposit",
    provider: "Provider",
    type: "Type",
    withdraw: "Withdraw",
    deposit: "Deposit",
    settled: "Settled",
    amount: "Amount",
    stellarTx: "Stellar Tx",
    continue: "Continue",
  },
};

export type CardsText = typeof en;
