"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CardAmount,
  CardRule,
  CardStats,
  CardTitle,
  ChatCard,
  StatText,
} from "@/components/chat/chat-card";
import { useTranslations } from "@/components/i18n/locale-provider";
import { ArrowUpRightIcon } from "@/components/ui/icons/arrow-up-right";
import type { QuoteCard as Quote } from "@/lib/chat";
import { CARDS_TEXT } from "@/lib/i18n/cards";

interface QuoteCardProps {
  card: Quote;
  isEditable?: boolean;
  onUpdateQuote?: (updatedCard: Quote) => void;
}

/** Live swap quote: editable pay amount, a direction control on the seam. */
export function QuoteCard({
  card,
  isEditable = true,
  onUpdateQuote,
}: QuoteCardProps) {
  const t = useTranslations(CARDS_TEXT);
  const [fromToken, setFromToken] = useState(card?.pay?.badge || "XLM");
  const [toToken, setToToken] = useState(card?.receive?.badge || "USDC");
  const [payAmount, setPayAmount] = useState(card?.pay?.value || "30");
  const [receiveAmount, setReceiveAmount] = useState(
    card?.receive?.value || "",
  );
  // Stats are [rate, fee] (QuoteCard's tuple), read by position: their labels are in the card's language.
  const [rateText, setRateText] = useState(card?.stats?.[0]?.value || "—");
  const [feeText, setFeeText] = useState(card?.stats?.[1]?.value || "—");
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [rotated, setRotated] = useState(false);

  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  const fetchLiveQuote = useCallback(
    async (amount: string, from: string, to: string) => {
      const num = Number.parseFloat(amount);
      if (Number.isNaN(num) || num <= 0) {
        setReceiveAmount("0.00");
        return;
      }

      setLoadingQuote(true);
      try {
        const res = await fetch("/api/v1/swap?action=quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chain: "stellar",
            assetIn: from,
            assetOut: to,
            amount: amount,
            network: (card as any).network || "testnet",
          }),
        });

        if (res.ok) {
          const json = await res.json();
          const payload = json.data ?? json;
          if (payload.quote) {
            const q = payload.quote;
            setReceiveAmount(q.amountOut);
            setRateText(q.rate);
            setFeeText(q.estimatedFee || "—");

            if (onUpdateQuote) {
              const updatedCard: Quote = {
                ...card,
                pay: { ...card.pay, value: q.amountIn, badge: from },
                receive: { ...card.receive, value: q.amountOut, badge: to },
                // Same [rate, fee] order, keeping the card's own labels.
                stats: [
                  { lead: card.stats?.[0]?.lead ?? "Rate ", value: q.rate },
                  {
                    lead: card.stats?.[1]?.lead ?? "Est. Fee ",
                    value: q.estimatedFee || "—",
                  },
                ],
                _rawQuote: q,
              } as any;
              onUpdateQuote(updatedCard);
            }
          }
        }
      } catch (err) {
        console.warn("[QuoteCard] Error fetching live quote:", err);
      } finally {
        setLoadingQuote(false);
      }
    },
    [card, onUpdateQuote],
  );

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  const handlePayChange = (newVal: string) => {
    setPayAmount(newVal);
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      fetchLiveQuote(newVal, fromToken, toToken);
    }, 450);
  };

  const handleToggle = () => {
    if (!isEditable) return;
    setRotated((prev) => !prev);
    const newFrom = toToken;
    const newTo = fromToken;
    setFromToken(newFrom);
    setToToken(newTo);

    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    fetchLiveQuote(payAmount, newFrom, newTo);
  };

  const showHeader = Boolean(
    (card?.title && card.title.trim() && card.title.trim().toLowerCase() !== "swap") ||
    (card?.status && card.status.value && card.status.value.trim())
  );

  return (
    <ChatCard>
      {showHeader ? (
        <>
          <CardTitle title={card?.title || t.quote.title}>
            {card?.status ? <StatText stat={card.status} /> : null}
          </CardTitle>
          <CardRule />
        </>
      ) : null}

      {/* The direction control sits on the seam between the two rows. */}
      <div className="relative flex w-full flex-col gap-2">
        <CardAmount
          row={{
            caption: card?.pay?.caption || t.common.youPay,
            value: payAmount,
            badge: fromToken,
          }}
          isInput={isEditable}
          inputValue={payAmount}
          onInputChange={handlePayChange}
        />

        <CardAmount
          row={{
            caption: card?.receive?.caption || t.common.youReceive,
            value: loadingQuote ? t.common.calculating : receiveAmount,
            badge: toToken,
          }}
        />

        <button
          type="button"
          onClick={handleToggle}
          disabled={!isEditable}
          aria-label={t.quote.swapDirection}
          className="tap absolute top-1/2 left-1/2 z-10 flex size-7.5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-jumpa-primary-600 text-jumpa-alt-400 shadow-md active:scale-90 disabled:cursor-default"
        >
          <ArrowUpRightIcon
            className={`size-4 transition-transform duration-300 ${
              rotated ? "rotate-180" : ""
            }`}
          />
        </button>
      </div>

      <CardRule />

      <CardStats
        stats={[
          { lead: t.quote.rate, value: rateText },
          { lead: t.quote.fee, value: feeText },
        ]}
      />
    </ChatCard>
  );
}
