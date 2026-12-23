"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DetailPanel } from "@/components/chat/card-rows";
import {
  CardAmount,
  CardRule,
  CardStatusPill,
  CardTitle,
  ChatCard,
  ReferenceLine,
} from "@/components/chat/chat-card";
import { RampNotes, RampNotice } from "@/components/chat/ramp-parts";
import { useLocale, useTranslations } from "@/components/i18n/locale-provider";
import type { OnrampCard } from "@/lib/chat";
import { CARDS_TEXT, type CardsText } from "@/lib/i18n/cards";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { formatAmount } from "@/lib/transfer";

/** Shared with `ActionRow`'s pair, so the two read as the same control. */
const PILL =
  "tap flex h-8 items-center justify-center rounded-panel text-sm leading-4 font-medium active:scale-95 disabled:opacity-50";

/**
 * Where the order is. `delivering` is its own phase because the naira can land
 * well before the token does — the custom XLM onramp settles from treasury
 * after the deposit confirms, and that step used to read as "awaiting transfer".
 */
type Phase = "awaiting" | "delivering" | "done" | "failed" | "error";

const STATUS: Record<
  Phase,
  { text: keyof CardsText["status"]; tone: "pending" | "done" | "failed" }
> = {
  awaiting: { text: "awaitingTransfer", tone: "pending" },
  delivering: { text: "delivering", tone: "pending" },
  done: { text: "completed", tone: "done" },
  failed: { text: "failed", tone: "failed" },
  error: { text: "error", tone: "failed" },
};

/** The status route is what triggers settlement, so a pending card keeps asking. */
const POLL_MS = 12_000;
/** ~10 minutes of it, then the button carries on by hand. */
const POLL_LIMIT = 50;

/** Groups a figure, and leaves "Calculating…" or a dash alone. */
function amountText(value: string): string {
  return value && Number.isFinite(Number(value)) ? formatAmount(value) : value;
}

interface OnrampCheckoutCardProps {
  card: OnrampCard;
  onPaid?: () => void;
  /** Drops the order, same handler the other pending cards cancel through. */
  onCancel?: () => void;
}

/** Buying crypto with a bank transfer: pay this account, then say you have. */
export function OnrampCheckoutCard({
  card,
  onPaid,
  onCancel,
}: OnrampCheckoutCardProps) {
  const t = useTranslations(CARDS_TEXT);
  // The status route writes English; in other languages the card's own copy stands in for it.
  const serverCopy = useLocale().locale === DEFAULT_LOCALE;
  const [phase, setPhase] = useState<Phase>(() =>
    card.status === "confirmed" || card.status === "completed"
      ? "done"
      : card.status === "error"
        ? "error"
        : "awaiting",
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  // Held in a ref so a parent re-rendering its handler cannot restart the poll.
  const paidRef = useRef(onPaid);
  paidRef.current = onPaid;

  const pending = phase === "awaiting" || phase === "delivering";

  const check = useCallback(
    async (manual: boolean) => {
      if (!card.reference) return;
      if (manual) {
        setChecking(true);
        setNotice(null);
      }

      try {
        const res = await fetch(
          `/api/v1/exchange/status?reference=${encodeURIComponent(card.reference)}`,
        );
        const data = await res.json();
        const message = serverCopy ? data?.message : undefined;

        if (data?.success && data.isCompleted) {
          setPhase("done");
          setNotice(null);
          paidRef.current?.();
        } else if (data?.success && data.isFailed) {
          setPhase("failed");
          setNotice(message || t.onramp.failed);
        } else if (data?.success && data.isProcessing) {
          setPhase("delivering");
          setNotice(message || t.onramp.received);
        } else if (manual) {
          setNotice(
            data?.success && data.isAwaitingDeposit
              ? t.onramp.notSeenYet
              : message || (serverCopy && data?.error) || t.onramp.verifyFailed,
          );
        }
      } catch {
        if (manual) setNotice(t.onramp.networkError);
      } finally {
        if (manual) setChecking(false);
      }
    },
    [card.reference, t, serverCopy],
  );

  // Settlement only happens when something asks for the status, so the card asks
  // on its own rather than leaving the user to press the button again. `pending`
  // is a boolean, so awaiting → delivering does not restart the interval.
  useEffect(() => {
    if (!pending || !card.reference) return;

    let polls = 0;
    check(false);
    const timer = setInterval(() => {
      polls += 1;
      if (polls >= POLL_LIMIT) {
        clearInterval(timer);
        return;
      }
      check(false);
    }, POLL_MS);

    return () => clearInterval(timer);
  }, [pending, card.reference, check]);

  const status = {
    label: t.status[STATUS[phase].text],
    tone: STATUS[phase].tone,
  };

  return (
    <>
      <ChatCard>
        <CardTitle title={card.title || t.onramp.title}>
          <CardStatusPill status={status} />
        </CardTitle>

        <CardRule />

        <CardAmount
          row={{
            caption: t.common.youPay,
            value: amountText(card.fiatAmount),
            badge: card.fiatCurrency || "NGN",
          }}
        />
        <CardAmount
          row={{
            caption: t.common.youReceive,
            value:
              card.cryptoAmount === "—"
                ? t.common.calculating
                : amountText(card.cryptoAmount),
            badge: card.cryptoToken,
          }}
        />

        {phase === "error" ? (
          <RampNotice tone="error">{t.onramp.bankError}</RampNotice>
        ) : (
          <DetailPanel
            details={{
              lines: [
                { label: t.bank.bankName, value: card.bankName },
                { label: t.bank.accountName, value: card.accountName },
              ],
              field: {
                caption: t.bank.accountNumber,
                value: card.accountNumber,
              },
              action: {
                label: t.common.copy,
                kind: "copy",
              },
            }}
          />
        )}

        {/* Instructions, so they go once there is nothing left to do. */}
        {pending && card.notes && card.notes.length > 0 ? (
          <RampNotes notes={card.notes} />
        ) : null}

        {notice ? (
          <RampNotice tone={phase === "failed" ? "error" : "pending"}>
            {notice}
          </RampNotice>
        ) : null}

        {card.reference ? (
          <>
            <CardRule />
            <ReferenceLine reference={card.reference} />
          </>
        ) : null}
      </ChatCard>

      {pending ? (
        <div className="mt-1.5 flex gap-1.75 self-start">
          {/* Nothing to cancel once the money has landed. */}
          {onCancel && phase === "awaiting" ? (
            <button
              type="button"
              onClick={onCancel}
              disabled={checking}
              className={`${PILL} bg-jumpa-neutral-750 px-4 text-jumpa-neutral-275`}
            >
              {t.common.cancel}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => check(true)}
            disabled={checking}
            className={`${PILL} gap-2 bg-jumpa-primary-600 px-4 text-jumpa-neutral-25`}
          >
            {checking ? (
              <>
                <span className="size-3 animate-spin rounded-full border-2 border-jumpa-white border-t-transparent" />
                {t.onramp.checking}
              </>
            ) : phase === "delivering" ? (
              t.onramp.refresh
            ) : (
              t.onramp.sent
            )}
          </button>
        </div>
      ) : null}
    </>
  );
}
