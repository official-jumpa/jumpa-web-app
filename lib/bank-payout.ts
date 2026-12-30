import { calculateNgnWithdrawalFee } from "@/lib/ngn-account";
import { ACCOUNT_NUMBER_MIN } from "@/lib/transfer";
import { checkLength, type FormErrors } from "@/lib/validation";

/** Paying a bank straight from the Naira balance. Everything else is a cash-out. */
export const NAIRA_NETWORK = "Nigeria Bank";

type PayoutNetwork = {
  chain: "fiat" | "stellar" | "base" | "solana" | "tron" | "ethereum";
  assets: readonly string[];
};

/** Where a bank payout can be paid from. */
export const PAYOUT_NETWORKS: Record<string, PayoutNetwork> = {
  [NAIRA_NETWORK]: { chain: "fiat", assets: ["NGN"] },
  Stellar: { chain: "stellar", assets: ["USDC"] },
  Base: { chain: "base", assets: ["USDC"] },
  Solana: { chain: "solana", assets: ["USDC", "USDT"] },
  Tron: { chain: "tron", assets: ["USDT", "USDC"] },
  Ethereum: { chain: "ethereum", assets: ["USDC", "USDT"] },
};

/** Assets a bank payout can be paid from today. */
export const PAYOUT_ASSETS = ["NGN", "USDT", "USDC"] as const;

export const payoutNetworksFor = (asset: string): string[] =>
  Object.keys(PAYOUT_NETWORKS).filter((network) =>
    PAYOUT_NETWORKS[network].assets.includes(asset),
  );

export type BankForm = {
  account: string;
  bank: string;
  network: string;
  asset: string;
};

/** Opening form; an unknown network or asset in the link falls back to Naira. */
export function initialBankForm(network?: string, asset?: string): BankForm {
  const known = network && PAYOUT_NETWORKS[network] ? network : NAIRA_NETWORK;
  const { assets } = PAYOUT_NETWORKS[known];
  return {
    account: "",
    bank: "",
    network: known,
    asset: asset && assets.includes(asset) ? asset : assets[0],
  };
}

/** Same network where it carries the asset, else the first that does. */
export function withPayoutAsset(form: BankForm, asset: string): BankForm {
  const networks = payoutNetworksFor(asset);
  return {
    ...form,
    asset,
    network: networks.includes(form.network) ? form.network : networks[0],
  };
}

/** What the bank said about an account number: its holder, or why it couldn't tell. */
export type BankLookup = {
  checking: boolean;
  name?: string;
  /** The account belongs to another Jumpa user, so paying it is free. */
  internal: boolean;
  error?: string;
};

/** What has to be right before the amount is asked for. */
export function bankFormErrors(
  form: BankForm,
  lookup: BankLookup,
): FormErrors<"account" | "bank"> {
  const errors: FormErrors<"account" | "bank"> = {};
  const account = checkLength(
    form.account,
    ACCOUNT_NUMBER_MIN,
    "Account numbers",
    "Enter the recipient's account number.",
  );
  if (account) errors.account = account;
  if (!form.bank) errors.bank = "Choose the recipient's bank.";
  if (!account && form.bank && !lookup.name) {
    errors.account =
      lookup.error ?? "Checking the account name. Try again in a moment.";
  }
  return errors;
}

/** Fee on a Naira payout; money moving between Jumpa accounts is free. */
export const nairaPayoutFee = (amount: number, internal: boolean): number =>
  internal ? 0 : calculateNgnWithdrawalFee(amount);

/** Kobo only where there is some, as the amounts are typed: "₦25,000". */
export const plainNaira = (value: number): string =>
  `₦${value.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;

/** The most Naira that can be sent once its own fee tier is kept back. */
export function maxNairaPayout(balance: number, internal: boolean): number {
  if (balance <= 0) return 0;
  if (internal) return balance;
  const candidate = balance - calculateNgnWithdrawalFee(balance);
  if (candidate <= 0) return 0;
  return Math.max(0, balance - calculateNgnWithdrawalFee(candidate));
}
