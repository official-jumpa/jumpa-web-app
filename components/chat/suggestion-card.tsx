"use client";

import type { ReactNode } from "react";
import { useTranslations } from "@/components/i18n/locale-provider";
import { BadgePercentIcon } from "@/components/ui/icons/badge-percent";
import { EuroCircleIcon } from "@/components/ui/icons/euro-circle";
import { MoneyBillIcon } from "@/components/ui/icons/money-bill";
import { SwitchHorizontalIcon } from "@/components/ui/icons/switch-horizontal";
import { WalletPlusIcon } from "@/components/ui/icons/wallet-plus";
import { CHAT_TEXT, type ChatText } from "@/lib/i18n/chat";

/** `prompt` is what gets sent when the label is not a request on its own. */
export type Suggestion = {
  label: string;
  Icon: (props: { className?: string }) => ReactNode;
  prompt?: string;
};

/** The main chat's chips; label and prompt both come from the dictionary. */
function defaultSuggestions(t: ChatText["suggestions"]): Suggestion[] {
  return [
    { ...t.addFunds, Icon: WalletPlusIcon },
    { ...t.cashIn, Icon: EuroCircleIcon },
    { ...t.checkBalance, Icon: MoneyBillIcon },
    { ...t.createSavings, Icon: BadgePercentIcon },
    // The design's "Swap 20 USD to XLM" names the pair and the amount, so it
    // quoted immediately and there was nothing left to choose.
    { ...t.swap, Icon: SwitchHorizontalIcon },
  ];
}

/**
 * Opening prompts, shown until the conversation starts. Side padding is 8, not the
 * design's 10 — its first chip row is 3px wider than the card and would wrap early.
 *
 * The 10px chip label is load-bearing: at 12px row one measures 361 against the
 * content box on a 393 screen and wraps 2/2/1 instead of the design's 3/2. The
 * card's px-1.5 is the same constraint — SF Pro Rounded puts row one at 333.6,
 * which needs 337 of content.
 */
export function SuggestionCard({
  onSelect,
  suggestions,
}: {
  onSelect?: (prompt: string) => void;
  suggestions?: Suggestion[];
}) {
  const t = useTranslations(CHAT_TEXT).suggestions;
  const chips = suggestions ?? defaultSuggestions(t);

  return (
    <div className="flex flex-wrap gap-x-1 gap-y-2 rounded-surface bg-jumpa-white px-2 py-2.5">
      {chips.map(({ label, Icon, prompt }) => (
        <button
          key={label}
          type="button"
          onClick={() => onSelect?.(prompt ?? label)}
          className="flex items-center gap-2 rounded-pill bg-jumpa-neutral-95 px-3 py-2 text-[10px] font-medium whitespace-nowrap text-jumpa-black tap hover:bg-jumpa-neutral-100 active:scale-95 cursor-pointer"
        >
          <Icon className="size-6 text-jumpa-primary-600" />
          {label}
        </button>
      ))}
    </div>
  );
}
