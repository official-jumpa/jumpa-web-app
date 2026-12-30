import { getAssetLogo } from "@/lib/assets";
import { COUNTRY_FLAGS, FLAGS } from "@/lib/flags";

export type SendOption = {
  code: string;
  name: string;
  kind: "fiat" | "crypto";
  icon: string;
};

const fiat = (code: string, name: string, icon: string): SendOption => ({
  code,
  name,
  kind: "fiat",
  icon,
});

const crypto = (code: string, name: string): SendOption => ({
  code,
  name,
  kind: "crypto",
  icon: getAssetLogo(code),
});

/** Everything the asset sheet lists, in its order; each flow says which are live. */
export const SEND_OPTIONS: readonly SendOption[] = [
  fiat("USD", "US Dollar", FLAGS.US),
  fiat("EUR", "Euro", FLAGS.EU),
  fiat("NGN", "Nigerian Naira", COUNTRY_FLAGS.NG),
  fiat("KES", "Kenyan Shilling", FLAGS.KE),
  fiat("GHS", "Ghana Cedis", FLAGS.GH),
  fiat("CNY", "Chinese Yuan", COUNTRY_FLAGS.CN),
  crypto("BTC", "Bitcoin"),
  crypto("ETH", "Ethereum network (ERC-20)"),
  crypto("USDT", "Tether USD"),
  crypto("USDC", "USD Coin"),
  crypto("XLM", "Stellar Lumens"),
  crypto("SOL", "Solana Network (SPL)"),
  crypto("TRX", "Tron"),
];

export const sendOptionIcon = (code: string): string =>
  SEND_OPTIONS.find((option) => option.code === code)?.icon ??
  getAssetLogo(code);

const NETWORK_LABELS: Record<string, string> = {
  Tron: "Tron (TRC20)",
  Ethereum: "Ethereum (ERC20)",
};

/** Network name with its token standard, as the pickers and the review print it. */
export const networkLabel = (network: string): string =>
  NETWORK_LABELS[network] ?? network;
