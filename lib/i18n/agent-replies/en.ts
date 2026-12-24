/**
 * Text the chat routes write into the transcript themselves: fixed replies,
 * the user's approval line, receipts and the errors shown word for word.
 * Amounts, symbols, names and addresses are passed in already formatted.
 */
export const en = {
  reply: {
    reviewCard:
      "Please review the card above and confirm to enter your PIN to complete this transaction.",
    processed: "I've processed your request.",
    cancelled: "Transaction cancelled.",
  },
  /** Posted as the user's own line once their PIN is accepted. */
  approved: {
    swap: "Swap approved",
    bridge: "Bridge authorised",
    savingsCreate: "Savings goal confirmed",
    savingsDeposit: "Savings deposit approved",
    savingsWithdraw: "Savings withdrawal approved",
    withdrawal: "Withdrawal approved",
    nairaConversion: "Naira conversion approved",
    transfer: "Transfer approved",
  },
  /** The receipt's chat line. */
  done: {
    swap: "✓ Swap confirmed",
    bridge: "✓ Bridge transfer initiated",
    bridgeIn: (seconds: string) => `✓ Bridge transfer initiated in ${seconds}s`,
    savingsCreate: "✓ Savings goal created",
    savingsCreated: (goal: string) => `✓ Savings goal "${goal}" created`,
    savingsDeposit: "✓ Savings deposit successful",
    savingsDeposited: (amount: string, goal: string) =>
      `✓ Deposited ${amount} USDC into "${goal}"`,
    savingsWithdraw: "✓ Savings withdrawal successful",
    savingsWithdrawn: (amount: string, goal: string) =>
      `✓ Withdrawn ${amount} USDC from "${goal}"`,
    withdrawal: (bank: string) => `✓ Withdrawal processing for ${bank}`,
    transfer: "✓ Transfer successful",
    nairaConversion: (paid: string, amount: string, token: string) =>
      `✓ Paid ${paid} from your Jumpa Naira account. Your ${amount} ${token} will arrive within 1–5 mins.`,
    /** Stand-ins when the card carries no name. */
    bankFallback: "bank",
    savingsFallback: "savings",
  },
  saveBeneficiary: {
    bank: (name: string) =>
      `Would you like to save this bank account (${name}) as a beneficiary so you can easily send money to them in the future?`,
    wallet: (address: string) =>
      `Would you like to save this wallet address (${address}) as a beneficiary so you can easily send money to them in the future?`,
    bankFallback: "bank account",
  },
  receipt: {
    status: {
      successful: "Successful",
      initiated: "Initiated",
      processing: "Processing",
      delivering: "Delivering",
    },
    title: {
      transfer: "Transfer",
      swap: "Swap",
      bridge: "Bridge Initiated",
      savingsCreated: "Savings Goal Created",
      savingsDeposit: "Savings Deposit",
      savingsWithdrawal: "Savings Withdrawal",
      withdrawal: "Withdrawal Processing",
      conversion: "Conversion Processing",
    },
    caption: {
      sent: "SENT",
      received: "RECEIVED",
      bridged: "BRIDGED",
      target: "TARGET",
      deposited: "DEPOSITED",
      withdrawn: "WITHDRAWN",
      processing: "PROCESSING",
      youReceive: "YOU RECEIVE",
    },
    /** Stat lead-ins; the trailing space separates them from the value. */
    lead: {
      recipient: "Recipient ",
      network: "Network ",
      networkFee: "Network Fee ",
      paid: "Paid ",
      received: "Received ",
      sent: "Sent ",
      fee: "Fee ",
      goalName: "Goal Name ",
      duration: "Duration ",
      initialDeposit: "Initial Deposit ",
      plan: "Plan ",
      amount: "Amount ",
      bank: "Bank ",
      accountName: "Account Name ",
      accountNo: "Account No. ",
      assetWithdrawn: "Asset Withdrawn ",
      time: "Time ",
      paidFrom: "Paid From ",
      transferFee: "Transfer Fee ",
      totalDebited: "Total Debited ",
    },
    value: {
      wallet: "Wallet",
      savingsGoal: "Savings Goal",
      days: (days: string) => `${days} Days`,
      nairaAccount: "Jumpa Naira account",
    },
  },
  /** Only errors lib/errors.ts shows verbatim; ones it matches on stay English in code. */
  error: {
    invalidRecipient:
      "Recipient must be a valid Stellar ('G...'), EVM ('0x...'), Tron ('T...'), or Solana address.",
    tronFeeUnpaid:
      "Your last USDT transfer's network fee is still unpaid. Send USDT once to settle it, then send TRX.",
    depositAddressMissing:
      "Deposit address missing. Please initiate a new offramp.",
    onchainFailed: "On-chain crypto transfer failed.",
    treasuryMissing: "Jumpa Treasury address is missing for this order.",
    conversionNotStarted: "Could not initiate conversion order.",
    conversionFailed: "Failed to initiate conversion order.",
    nairaSlow:
      "Your Naira transfer is taking longer than usual and is still processing. Check your transactions before trying again.",
    nairaPayoutFailed:
      "Could not complete transfer from your Jumpa Naira account. Please try again.",
  },
};

export type AgentRepliesText = typeof en;
