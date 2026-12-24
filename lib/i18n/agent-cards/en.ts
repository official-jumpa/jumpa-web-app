/**
 * Text the chat's tool runner writes into cards and choosers (lib/ai/tool-executor).
 * English is the source: its shape is the contract every other language matches.
 * Figures arrive already formatted; only the words around them live here.
 */
export const en = {
  common: {
    customAmount: "Custom Amount",
    youPay: "YOU PAY",
    youReceive: "YOU RECEIVE",
    accountNumber: "ACCOUNT NUMBER",
    accountName: "Account Name",
    bankName: "Bank Name",
    copy: "Copy",
    confirm: "Confirm",
    tokenOn: (token: string, network: string) => `${token} on ${network}`,
  },
  nairaAccount: {
    title: "Jumpa Naira account",
    account: "Account",
    balance: "Balance",
    sendToIt: "Send it to my Jumpa Naira account",
  },
  transfer: {
    title: "Transfer Funds",
    youllSend: "YOU'LL SEND",
    prompt: "Confirm transfer details",
  },
  swap: {
    title: "Swap",
    testnetDescription: "Test tokens",
    mainnetDescription: "Live funds from your wallet",
    onNetwork: (network: string) => `Swap on ${network}`,
    from: (token: string) => `Swap from ${token}`,
    receive: (token: string) => `Receive ${token}`,
    amountIn: (token: string) => `Amount in ${token}`,
    all: (amount: string, token: string) => `Swap all (${amount} ${token})`,
    half: (amount: string, token: string) => `Swap half (${amount} ${token})`,
    amountReply: (amount: string, from: string, to: string, network: string) =>
      `Swap ${amount} ${from} to ${to} on Stellar ${network}`,
  },
  bridge: {
    title: "Bridge",
    arrival: "Arrival ",
    rate: "Rate ",
    fee: "Fee ",
    from: (chain: string) => `Bridge from ${chain}`,
    to: (chain: string) => `Bridge to ${chain}`,
    amountPlaceholder: "Enter amount in USDC",
  },
  onramp: {
    title: "Buy Crypto / Deposit",
    depositFor: (naira: string, where: string) =>
      `Deposit ₦${naira} for ${where}`,
    minPlaceholder: (min: string) => `Amount in naira, ₦${min} or more`,
    buyToken: (token: string) => `Buy ${token}`,
    nairaFeeHandle: (fee: string) => `Jumpa Naira account · Fee ₦${fee}`,
    totalDebit: "TOTAL DEBIT (INCL. FEE)",
    receiveOn: (amount: string, token: string, chain: string) =>
      `Receive ~${amount} ${token} on ${chain}`,
    payElsewhere: "Pay from another bank",
    payElsewhereDescription: (naira: string) =>
      `Transfer ₦${naira} from an external bank`,
    payElsewhereReply: (amount: string, token: string, chain?: string) =>
      `Pay from another bank for ${amount} ${token}${chain ? ` on ${chain}` : ""}`,
    funded: "I have funded my account",
    fundedDescription: "Recheck balance and continue",
    fundedReply: (amount: string, token: string, chain?: string) =>
      `I have funded my Jumpa Naira account, buy ${amount} ${token}${chain ? ` on ${chain}` : ""}`,
    expiresAt: (time: string) =>
      `This account expires at ${time}. Pay before then.`,
    exactAmountNote:
      "Transfer the exact amount from a bank account in your own name.",
    customTitle: (token: string) => `Buy ${token} with NGN`,
    customExactNote: (naira: string) =>
      `Transfer exactly ₦${naira} from a bank account in your own name.`,
    customLockedNote: (amount: string, token: string) =>
      `${amount} ${token} is locked for this order and lands in your Jumpa Stellar wallet once the transfer confirms.`,
  },
  offramp: {
    title: "Withdrawal",
    sell: (token: string, network?: string) =>
      network ? `Sell my ${token} on ${network}` : `Sell my ${token}`,
    enterAnotherAccount: "Enter another account number",
    accountNumberPlaceholder: "10-digit account number",
    savedAccountTitle: "Saved Account",
    savedBankAccount: "Saved bank account",
    sendTo: (accountNumber?: string, bankName?: string) =>
      `Send it to ${accountNumber} at ${bankName}`,
    enterBankName: "Enter bank name",
    bankNamePlaceholder: "Bank name",
    bridgeDescription: (chain: string) =>
      `Move USDC to ${chain} to cash out to bank immediately`,
    bridgeReply: (chain: string) => `Bridge USDC to ${chain}`,
  },
  /** A saved plan on the chat's plans card, as the savings screens word it. */
  plan: {
    kind: { lock: "Locked", circle: "Circle", individual: "Target" },
    noDeadline: "No deadline",
    daysLeft: (days: number) => `${days} day${days === 1 ? "" : "s"} left`,
    /** Keyed by the stored status; one not listed shows as stored. */
    status: {
      Active: "Active",
      Matured: "Matured",
      Completed: "Completed",
      Closed: "Closed",
      Paused: "Paused",
    } as Record<string, string>,
  },
  savings: {
    categories: {
      rent: "Rent",
      travel: "Travel",
      groceries: "Groceries",
      transportation: "Transportation",
      others: "Others",
    },
    categoryPlaceholder: "Enter a category",
    amountPlaceholder: "Enter an amount",
    days: (days: number) => `${days} days`,
    customDuration: "Custom",
    durationPlaceholder: "Number of days",
    skipDeposit: "$0 (Skip for now)",
    usdPlaceholder: "Amount in USD",
    fallbackCategory: "Savings",
    goalHandle: (category: string, days: number) =>
      `${category} • ${days} days`,
    initialDeposit: "INITIAL DEPOSIT",
    targetAmount: "TARGET AMOUNT",
    confirmCreate: (name: string) => `Confirm creating saving for ${name}`,
    createGoal: "Create New Savings Goal",
    createGoalReply: "I want to create a savings goal",
    depositTo: (name: string) => `Deposit to ${name}`,
    withdrawFrom: (name: string) => `Withdraw from ${name}`,
    progressHandle: (current: string, target: string) =>
      `Current: $${current} • Target: $${target}`,
    youllDeposit: "YOU'LL DEPOSIT",
    confirmDeposit: (name: string) => `Confirm deposit to ${name}`,
    fullBalance: (amount: string) => `Full Balance ($${amount})`,
    maxPlaceholder: (amount: string) => `Amount (Max $${amount})`,
    earlyPenalty: (amount: string) =>
      `Early lock withdrawal (5% penalty: -$${amount})`,
    netPayout: (amount: string) => `Net payout to wallet: $${amount} USDC`,
    youllReceive: "YOU'LL RECEIVE",
    confirmWithdraw: (name: string) => `Confirm withdrawal from ${name}`,
  },
};

export type AgentCardsText = typeof en;
