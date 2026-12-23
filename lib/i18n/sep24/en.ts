/** Fixed text on the SEP-24 partner sheet; anchor names and anchor messages stay as sent. */
export const en = {
  /** The noun in "Deposit with Anclap", "Deposit complete"... */
  verb: {
    deposit: "Deposit",
    withdraw: "Withdraw",
  },
  /** One line under the provider switch, keyed by anchor id. */
  blurb: {
    anclap: "Deposit or withdraw with Anclap on Stellar.",
    moneygram: "Cash-in and cash-out at MoneyGram locations worldwide.",
    testanchor: "Try a simulated deposit or withdrawal on Stellar Testnet.",
  },
  header: {
    title: (verb: string, anchor: string) => `${verb} with ${anchor}`,
    live: "Live",
    paidOutFrom: "Paid out from your Jumpa Stellar wallet",
    landsIn: "Lands in your Jumpa Stellar wallet",
    dismiss: "Dismiss",
    close: "Close",
  },
  form: {
    youWithdraw: "You withdraw",
    youDeposit: "You deposit",
    min: (amount: string) => `Min ${amount}`,
    max: (amount: string) => `Max ${amount}`,
    asset: "Asset",
    /** Not `use…`: Biome would read it as a hook. */
    applyAmount: (amount: string) => `Use ${amount}`,
    leaveBlank: (anchor: string) =>
      `Leave it blank to set the amount in ${anchor}.`,
    email: "Email",
    optional: "optional",
    emailPlaceholder: "you@example.com",
    emailShared: (anchor: string) =>
      `Shared with ${anchor} to fill in your details.`,
    fromWallet: "From your Stellar wallet",
    toWallet: "To your Stellar wallet",
    copyAddress: "Copy address",
    checking: (anchor: string) => `Checking ${anchor}…`,
    continueTo: (anchor: string) => `Continue to ${anchor}`,
  },
  amount: {
    aboveZero: "Enter an amount above 0.",
    atLeast: (anchor: string, amount: string, asset: string) =>
      `${anchor} accepts at least ${amount} ${asset}.`,
    upTo: (anchor: string, amount: string, asset: string) =>
      `${anchor} accepts up to ${amount} ${asset}.`,
  },
  status: {
    processing: "Processing",
    completed: "Completed",
    awaitingPayment: "Waiting for your payment",
    readyToSend: "Ready to send",
    failed: "Failed",
    refunded: "Refunded",
    awaitingYou: "Waiting for you",
    updatesAutomatically: "Updates automatically",
    checking: "Checking…",
    checkNow: "Check now",
  },
  /** The "What happens next" list and the live progress steps. */
  steps: {
    nextTitle: "What happens next",
    confirmWithPin: "Confirm with your PIN",
    verified: "Verified with your PIN",
    addPayoutDetails: (anchor: string) =>
      `Add your payout details in ${anchor}`,
    opensSecureWindow: "It opens in a secure window.",
    sendAsset: (asset: string, anchor: string) => `Send ${asset} to ${anchor}`,
    sendTheAsset: (asset: string) => `Send the ${asset} (Jumpa covers the fee)`,
    feeCovered: "Jumpa covers the network fee.",
    paysYouOut: (anchor: string) => `${anchor} pays you out`,
    takesMinutes: "This can take a few minutes.",
    finishIn: (anchor: string) => `Finish in ${anchor}`,
    finishInSecureWindow: (anchor: string) =>
      `Finish in ${anchor}'s secure window`,
    sendPayment: (anchor: string) =>
      `Send your payment the way ${anchor} showed you.`,
    addDetails: "Add your details in the secure window.",
    confirmsPayment: (anchor: string) => `${anchor} confirms your payment`,
    arrivesInWallet: (asset: string) => `${asset} arrives in your wallet`,
    arrivesInJumpaWallet: (asset: string) =>
      `${asset} arrives in your Jumpa wallet`,
  },
  result: {
    completeTitle: (verb: string) => `${verb} complete`,
    payoutSent: (anchor: string) => `${anchor} has sent your payout.`,
    amountInWallet: (amount: string, asset: string) =>
      `${amount} ${asset} is in your Jumpa wallet.`,
    assetInWallet: (asset: string) => `Your ${asset} is in your Jumpa wallet.`,
    done: "Done",
    viewOnExplorer: "View on Stellar Expert",
    tryAgain: "Try again",
  },
  failure: {
    refundedTitle: (verb: string) => `${verb} refunded`,
    refundedBody: (anchor: string) => `${anchor} sent the funds back.`,
    expiredTitle: "Session expired",
    expiredBody: (anchor: string) =>
      `It timed out before it was finished in ${anchor}.`,
    failedTitle: (verb: string) => `${verb} didn't go through`,
    outsideLimitsBody: (anchor: string) =>
      `The amount was outside ${anchor}'s limits.`,
    noMarketBody: (anchor: string) =>
      `${anchor} can't process this asset right now.`,
    problemBody: (anchor: string, verb: string) =>
      `${anchor} reported a problem with this ${verb.toLowerCase()}.`,
  },
  errors: {
    moneygramUnavailable:
      "MoneyGram Access isn't active for this region yet. Choose Anclap or Stellar Testnet to continue.",
    aboveLimit: (anchor: string, asset: string) =>
      `That's above ${anchor}'s limit for ${asset}. Try a smaller amount.`,
    belowMinimum: (anchor: string, asset: string) =>
      `That's below ${anchor}'s minimum for ${asset}. Try a larger amount.`,
    partnerUnreachable: "Couldn't reach the partner. Try again.",
    paymentNotSent: "Couldn't send the payment. Try again.",
    networkError: "Network error contacting the partner. Try again.",
  },
  portal: {
    windowTitle: (anchor: string) => `${anchor} secure window`,
    notLoading: "Not loading? Open it in a new tab",
    open: (anchor: string) => `Open ${anchor}`,
    reopen: (anchor: string) => `Reopen ${anchor}`,
    sendButton: (asset: string, anchor: string) => `Send ${asset} to ${anchor}`,
  },
  summary: {
    provider: "Provider",
    amount: "Amount",
    reference: "Reference",
    copyReference: "Copy reference",
    wallet: "Wallet",
    stellarTx: "Stellar Tx",
  },
  pin: {
    sendingToPartner: "Sending funds to partner…",
    connectingTo: (anchor: string) => `Connecting to ${anchor}…`,
  },
};

export type Sep24Text = typeof en;
