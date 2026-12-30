import { useState } from "react";
import { ChoiceRow } from "@/components/send/flow/choice-row";
import { CoinMark } from "@/components/send/flow/coin-mark";
import { PickerSheet } from "@/components/send/flow/picker-sheet";
import { getAssetLogo } from "@/lib/assets";
import { networkLabel } from "@/lib/send-assets";

export type NetworkChoice = {
  network: string;
  /** What sending on it costs, e.g. "Fee 1 USDT". */
  fee?: string;
};

/** Pick the network the money moves on. The one in use is listed first. */
export function NetworkSheet({
  choices,
  picked,
  onPick,
  onClose,
}: {
  choices: readonly NetworkChoice[];
  picked: string;
  onPick: (network: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const shown = choices
    .filter(({ network }) =>
      networkLabel(network).toLowerCase().includes(wanted),
    )
    .sort(
      (a, b) => Number(b.network === picked) - Number(a.network === picked),
    );

  return (
    <PickerSheet
      title="Select Network"
      search={{
        value: query,
        onChange: setQuery,
        placeholder: "Search Network",
      }}
      onClose={onClose}
    >
      <ul className="flex min-h-60 flex-col pt-1">
        {shown.map(({ network, fee }) => (
          <li key={network}>
            <ChoiceRow
              size="md"
              icon={<CoinMark src={getAssetLogo(network)} />}
              title={networkLabel(network)}
              detail={fee}
              picked={network === picked}
              onPick={() => onPick(network)}
            />
          </li>
        ))}
        {shown.length === 0 ? (
          <li className="py-10 text-center text-sm leading-5 text-jumpa-plum-500">
            No network matches “{query.trim()}”.
          </li>
        ) : null}
      </ul>
    </PickerSheet>
  );
}
