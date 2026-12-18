"use client";

import { useNativeSendFee } from "@/hooks/use-native-send-fee";
import { useTokenSendFee } from "@/hooks/use-token-send-fee";
import { usdEquivalent } from "@/lib/token-amount";
import type { NetworkConfig } from "@/lib/transfer";

/**
 * The network fee for sending `asset` to `to`: the label to print, and how much
 * of the balance has to stay behind to pay it. Live for a chain's own coin and
 * for Tron tokens; every other send keeps the network's static label.
 */
export function useSendFee({
  chain,
  asset,
  to,
  priceUsd,
  fallback,
}: {
  chain: NetworkConfig["chain"];
  asset: string;
  to: string;
  priceUsd?: number;
  /** The network's static fee label. */
  fallback: string;
}): { label: string; holdback?: number } {
  const nativeFee = useNativeSendFee(chain, asset);
  const tokenFee = useTokenSendFee(chain, asset, to);

  if (nativeFee) {
    const usd = usdEquivalent(nativeFee.fee, priceUsd);
    const amount = nativeFee.fee.toLocaleString("en-US", {
      maximumSignificantDigits: 2,
    });
    return {
      label: `${amount} ${asset}${usd ? ` (${usd.replace("≈ ", "~")})` : ""}`,
      holdback: nativeFee.holdback,
    };
  }

  if (tokenFee) {
    const usd =
      !tokenFee.sponsored && tokenFee.feeUsd
        ? ` (~$${tokenFee.feeUsd.toFixed(2)})`
        : "";
    return {
      label: `${tokenFee.fee} ${tokenFee.feeAsset}${usd}`,
      // A sponsored fee is charged in the token itself, on top of the amount.
      holdback: tokenFee.sponsored ? Number(tokenFee.fee) : undefined,
    };
  }

  return { label: fallback };
}
