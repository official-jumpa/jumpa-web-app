"use client";

import Image from "next/image";
import { useState } from "react";
import { ContactRow } from "@/components/chat/card-rows";
import {
  CardAmount,
  CardRule,
  CardTitle,
  ChatCard,
} from "@/components/chat/chat-card";
import { useTranslations } from "@/components/i18n/locale-provider";
import { getAssetLogo } from "@/lib/assets";
import type { AssetOption, TransferCard as Transfer } from "@/lib/chat";
import { cn } from "@/lib/cn";
import { CARDS_TEXT } from "@/lib/i18n/cards";

/** Outgoing transfer awaiting confirmation: who, how much, and paid from what. */
export function TransferCard({
  card,
  onSelectOption,
  onReply,
}: {
  card: Transfer;
  onSelectOption?: (symbol: string) => void;
  onReply?: (reply: string) => void;
}) {
  const t = useTranslations(CARDS_TEXT).transfer;
  const contact = card?.contact || { name: t.recipient, handle: "" };
  const options = Array.isArray(card?.options) ? card.options : [];
  const [selectedSymbol, setSelectedSymbol] = useState(
    options.find((option) => option.selected)?.symbol ||
      options[0]?.symbol ||
      "USDC",
  );

  const handleSelect = (symbol: string) => {
    setSelectedSymbol(symbol);
    onSelectOption?.(symbol);
  };

  // The backend sends the raw address as both, and repeating it reads as a bug.
  const meta =
    contact.handle && contact.handle !== contact.name ? contact.handle : "";

  return (
    <ChatCard>
      {meta ? (
        <ContactRow
          contact={{ name: contact.name, meta, avatar: contact.avatar }}
        />
      ) : (
        <CardTitle title={contact.name} />
      )}

      <CardRule />
      <CardAmount row={card?.amount || { caption: t.amount, value: "" }} />
      <CardRule />

      {card?.prompt ? (
        <p className="px-2.5 text-[11px] leading-4 text-jumpa-black/50">
          {card.prompt}
        </p>
      ) : null}

      {options.map((option) => (
        <AssetRow
          key={option.symbol}
          option={option}
          isSelected={option.symbol === selectedSymbol}
          onSelect={() => handleSelect(option.symbol)}
        />
      ))}

      {card?.secondaryAction && onReply ? (
        <>
          <CardRule />
          <button
            type="button"
            onClick={() => onReply(card.secondaryAction!.reply)}
            className="tap flex h-10 w-full items-center justify-center rounded-panel bg-jumpa-white text-xs leading-4 font-medium text-jumpa-black/80 active:scale-[0.99]"
          >
            {card.secondaryAction.label}
          </button>
        </>
      ) : null}
    </ChatCard>
  );
}

/** One payment source: token, its balance, and what it contributes. */
function AssetRow({
  option,
  isSelected,
  onSelect,
}: {
  option: AssetOption;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const t = useTranslations(CARDS_TEXT).transfer;
  const logo = getAssetLogo(option.symbol);

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={isSelected}
      // Both states carry a border so selecting one cannot change the height.
      className={cn(
        "tap flex h-16 w-full items-center gap-2.5 rounded-surface border p-3 text-left active:scale-[0.99]",
        isSelected
          ? "border-jumpa-primary-600 bg-jumpa-primary-100"
          : "border-transparent bg-jumpa-white",
      )}
    >
      {logo ? (
        <Image
          src={logo}
          alt={option.symbol}
          width={28}
          height={28}
          className="size-7 shrink-0 rounded-full object-contain"
        />
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 px-1">
        <span className="truncate text-base leading-5 font-semibold text-jumpa-black">
          {option.symbol}
        </span>
        <span className="truncate text-[10px] leading-3 tracking-wider text-jumpa-black/50 uppercase">
          {t.balance}{" "}
          <span className="font-bold text-jumpa-black">{option.balance}</span>
        </span>
      </span>

      <span className="shrink-0 px-2 text-lg leading-5.5 font-medium whitespace-nowrap text-jumpa-neutral-550">
        {option.amount}
      </span>
    </button>
  );
}
