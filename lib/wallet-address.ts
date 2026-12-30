import { NETWORK_CONFIGS, NETWORKS, type NetworkConfig } from "@/lib/transfer";

type Chain = NetworkConfig["chain"];

const EVM = /^0x[a-fA-F0-9]{40}$/;
const TRON = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;

const FORMAT: Record<Chain, RegExp> = {
  tron: TRON,
  stellar: /^G[A-Z2-7]{55}$/,
  base: EVM,
  eth: EVM,
  solana: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/,
};

const CHAIN_LABEL: Record<Chain, string> = {
  tron: "Tron",
  stellar: "Stellar",
  base: "EVM",
  eth: "EVM",
  solana: "Solana",
};

/** What to send on a network when the asset picked before it isn't carried there. */
const DEFAULT_ASSET: Record<Chain, string> = {
  tron: "USDT",
  stellar: "XLM",
  base: "USDC",
  eth: "USDC",
  solana: "SOL",
};

export type CryptoForm = {
  address: string;
  asset: string;
  network: string;
  memo: string;
};

export const EMPTY_CRYPTO_FORM: CryptoForm = {
  address: "",
  asset: "USDT",
  network: "Tron",
  memo: "",
};

const carries = (network: string, asset: string) =>
  NETWORK_CONFIGS[network].assets.includes(asset);

/** Networks an address could belong to. A Tron address also reads as base58, so it is never taken for Solana. */
export function networksForAddress(address: string): string[] {
  const isTron = TRON.test(address);
  return NETWORKS.filter((network) => {
    const { chain } = NETWORK_CONFIGS[network];
    return FORMAT[chain].test(address) && !(isTron && chain !== "tron");
  });
}

/** The form on `network`, keeping the asset where that network carries it. */
export const onSendNetwork = (
  form: CryptoForm,
  network: string,
): CryptoForm => ({
  ...form,
  network,
  asset: carries(network, form.asset)
    ? form.asset
    : DEFAULT_ASSET[NETWORK_CONFIGS[network].chain],
});

/** Takes an address, moving to a network it fits when the current one doesn't. */
export function withAddress(form: CryptoForm, address: string): CryptoForm {
  const next = { ...form, address };
  const fits = networksForAddress(address.trim());
  if (fits.length === 0 || fits.includes(form.network)) return next;
  return onSendNetwork(
    next,
    fits.find((network) => carries(network, form.asset)) ?? fits[0],
  );
}

/** Takes an asset, moving to a network that carries it; one the address fits comes first. */
export function withSendAsset(form: CryptoForm, asset: string): CryptoForm {
  if (carries(form.network, asset)) return { ...form, asset };
  const options = NETWORKS.filter((network) => carries(network, asset));
  const fits = networksForAddress(form.address.trim());
  return {
    ...form,
    asset,
    network: options.find((network) => fits.includes(network)) ?? options[0],
  };
}

/** The live network a saved recipient's chain name ("TRON", "ETH") stands for. */
export const networkForChain = (chain: string): string | undefined =>
  NETWORKS.find(
    (network) =>
      NETWORK_CONFIGS[network].network === "mainnet" &&
      network.toLowerCase().startsWith(chain.trim().toLowerCase()),
  );

/** Why an address can't be sent to on `network`, or undefined when it can. */
export function addressError(
  address: string,
  network: string,
): string | undefined {
  const entered = address.trim();
  if (!entered) return "Enter the wallet address you are sending to.";
  if (/\s/.test(entered)) return "A wallet address cannot contain spaces.";
  const { chain } = NETWORK_CONFIGS[network];
  return FORMAT[chain].test(entered)
    ? undefined
    : `Invalid ${CHAIN_LABEL[chain]} address`;
}
