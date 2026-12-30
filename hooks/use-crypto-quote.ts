"use client";

import { useFiatRates } from "@/hooks/use-fiat-rates";
import { useNativeSendFee } from "@/hooks/use-native-send-fee";
import { useTokenSendFee } from "@/hooks/use-token-send-fee";
import { findHolding, useWalletTokens } from "@/hooks/use-wallet-tokens";
import { networkLabel } from "@/lib/send-assets";
import type { SendQuote } from "@/lib/send-quote";
import { decimalsFor, usdEquivalent } from "@/lib/token-amount";
import {
  NETWORK_CONFIGS,
  sanitiseAmount,
  shortenAddress,
} from "@/lib/transfer";
import type { CryptoForm } from "@/lib/wallet-address";

export type CryptoQuote = SendQuote & {
  /** Network fee as printed, e.g. "0.00001 ETH (~$0.03)". */
  feeLabel: string;
};

/** A coin amount as the crypto screens print it: "120.50 USDT". */
const coinFigure = (value: number, asset: string) =>
  `${plainFigure(value, asset)} ${asset}`;

const plainFigure = (value: number, asset: string) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: decimalsFor(asset),
  });

/** Rounded down to what the asset carries, so Max never asks for more than is held. */
const roundDown = (value: number, asset: string) =>
  Number(sanitiseAmount(Math.max(0, value).toFixed(10), decimalsFor(asset)));

/** Every figure on an on-chain send: what can be sent, its fee and what leaves the wallet. */
export function useCryptoQuote(form: CryptoForm, amount: string): CryptoQuote {
  const { asset, network, address, memo } = form;
  const config = NETWORK_CONFIGS[network];
  const typed = Number.parseFloat(amount) || 0;

  const { tokens, ready, failed } = useWalletTokens({ includeTestnet: true });
  const holding = findHolding(
    tokens,
    asset,
    config.chain,
    config.network === "testnet",
  );
  const fiatRates = useFiatRates(true);
  // A chain's own coin pays its gas from the same balance, so Max leaves the fee behind.
  const native = useNativeSendFee(config.chain, asset);
  // A Tron token send whose gas Jumpa covers takes its fee in the token instead.
  const token = useTokenSendFee(config.chain, asset, address);
  const sponsoredFee = token?.sponsored ? Number(token.fee) : undefined;

  const holdback = native?.holdback ?? sponsoredFee ?? 0;
  const max = holding && roundDown(holding.balance - holdback, asset);

  const feeUsd = native && usdEquivalent(native.fee, holding?.priceUsd);
  const feeLabel = native
    ? `${native.fee.toLocaleString("en-US", { maximumSignificantDigits: 2 })} ${asset}${
        feeUsd ? ` (${feeUsd.replace("≈ ", "~")})` : ""
      }`
    : token
      ? `${token.fee} ${token.feeAsset}${
          !token.sponsored && token.feeUsd
            ? ` (~$${token.feeUsd.toFixed(2)})`
            : ""
        }`
      : config.feeLabel;
  // Only a fee in the coin being sent can be added to it.
  const sameCoinFee = native?.fee ?? sponsoredFee;

  const perUsd = fiatRates?.NGN?.perUsd;
  const naira = typed * (holding?.priceUsd ?? 0) * (perUsd ?? 0);
  const worth =
    naira > 0
      ? `≈ ₦${naira.toLocaleString("en-US", { maximumFractionDigits: naira < 100 ? 2 : 0 })}`
      : usdEquivalent(typed, holding?.priceUsd);

  const source = `${asset} wallet`;

  return {
    feeLabel,
    decimals: decimalsFor(asset),
    source,
    balance: holding ? coinFigure(holding.balance, asset) : null,
    held: holding ? plainFigure(holding.balance, asset) : null,
    max,
    available: holding ? coinFigure(holding.balance, asset) : asset,
    lowBalanceError:
      holdback > 0 && max !== undefined
        ? sponsoredFee !== undefined
          ? `Insufficient balance. A ${token?.fee} ${asset} network fee is added to this send, so you can send up to ${max} ${asset}.`
          : `Insufficient balance. Some ${asset} stays in your wallet for the network fee, so you can send up to ${max} ${asset}.`
        : undefined,
    // A balance that couldn't be read never blocks a send; the server checks it again.
    blocked: ready || failed ? undefined : "Getting your balance. One moment.",
    note: `${worth ? `${worth} · ` : ""}Network fee ${feeLabel}`,
    review: [
      { label: "To", value: shortenAddress(address.trim(), 6, 6) },
      { label: "Network", value: networkLabel(network) },
      { label: "They get", value: coinFigure(typed, asset) },
      { label: "Network fee", value: feeLabel },
      ...(sameCoinFee !== undefined
        ? [
            {
              label: "Total debit",
              value: coinFigure(typed + sameCoinFee, asset),
            },
          ]
        : []),
      ...(config.supportsMemo && memo.trim()
        ? [{ label: "Memo", value: memo.trim() }]
        : []),
      { label: "From", value: source },
    ],
  };
}
