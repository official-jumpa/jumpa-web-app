"use client";

import { useState } from "react";
import { DetailBox, DetailRow, RampShell } from "@/components/chat/ramp-parts";
import { useTranslations } from "@/components/i18n/locale-provider";
import {
  formatAnchorAmount,
  resolveAnchorOption,
  type Sep24CompletedInfo,
  Sep24Sheet,
} from "@/components/ramps/sep24-sheet";
import { ArrowUpRightIcon } from "@/components/ui/icons/arrow-up-right";
import { ChevronRightIcon } from "@/components/ui/icons/chevron-right";
import { CARDS_TEXT } from "@/lib/i18n/cards";

export interface Sep24CardProps {
  card: {
    anchorId?: string;
    anchorName?: string;
    assetCode?: string;
    account?: string;
    userName?: string;
    userEmail?: string;
    type?: "deposit" | "withdraw";
    amount?: string;
    summary?: string;
    status?: string;
    txHash?: string;
    explorerUrl?: string;
  };
}

const shorten = (hash: string) =>
  hash.length > 16 ? `${hash.slice(0, 6)}…${hash.slice(-6)}` : hash;

/** Entry point to the live SEP-10 / SEP-24 hosted anchor flow inside chat. */
export function Sep24Card({ card }: Sep24CardProps) {
  const t = useTranslations(CARDS_TEXT);
  const [open, setOpen] = useState(false);
  const [completed, setCompleted] = useState<Sep24CompletedInfo | null>(() =>
    card.status === "completed"
      ? {
          anchorName: card.anchorName || "Stellar Anchor",
          assetCode: card.assetCode || "XLM",
          amount: card.amount || "",
          txHash: card.txHash || null,
          explorerUrl: card.explorerUrl || null,
        }
      : null,
  );

  const anchorName =
    completed?.anchorName || card.anchorName || "Anclap (Mainnet) / MoneyGram";
  // A completed card names the partner that settled it, not the one first suggested.
  const anchor = completed
    ? resolveAnchorOption(undefined, completed.anchorName)
    : resolveAnchorOption(card.anchorId, card.anchorName);
  const assetCode = completed?.assetCode || card.assetCode || "ARS";
  const type = card.type || "deposit";
  const amount = completed?.amount || card.amount || "10";
  const account = card.account || "";
  const isDone = Boolean(completed);

  return (
    <>
      <RampShell
        title={
          type === "withdraw" ? t.sep24.withdrawTitle : t.sep24.depositTitle
        }
        status={isDone ? t.status.completed : t.status.ready}
        tone={isDone ? "done" : "pending"}
      >
        <DetailBox>
          <DetailRow label={t.sep24.provider} value={anchor.label} />
          <DetailRow
            label={t.sep24.type}
            value={type === "withdraw" ? t.sep24.withdraw : t.sep24.deposit}
          />
          <DetailRow
            label={isDone ? t.sep24.settled : t.sep24.amount}
            value={`${formatAnchorAmount(amount)} ${assetCode}`}
          />
          <DetailRow
            label={t.common.network}
            value={anchor.network === "testnet" ? "Stellar Testnet" : "Stellar"}
          />
          {completed?.txHash ? (
            <div className="flex items-start justify-between gap-3">
              <span className="shrink-0 text-[11px] leading-4 text-jumpa-neutral-400">
                {t.sep24.stellarTx}
              </span>
              {completed.explorerUrl ? (
                <a
                  href={completed.explorerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-xs leading-4 font-semibold text-jumpa-primary-600 underline"
                >
                  {shorten(completed.txHash)}
                  <ArrowUpRightIcon className="size-3" />
                </a>
              ) : (
                <span className="font-mono text-xs leading-4 font-semibold text-jumpa-black">
                  {shorten(completed.txHash)}
                </span>
              )}
            </div>
          ) : null}
        </DetailBox>

        {/* The badge already says Completed; a done card keeps no dead button. */}
        {isDone ? null : (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="tap flex h-11 w-full items-center justify-center gap-1.5 rounded-pill bg-jumpa-primary-600 text-xs leading-4 font-semibold text-jumpa-white active:scale-[0.98]"
          >
            {t.sep24.continue}
            <ChevronRightIcon className="size-3.5" />
          </button>
        )}
      </RampShell>

      <Sep24Sheet
        isOpen={open}
        onClose={() => setOpen(false)}
        onCompleted={(info) => setCompleted(info)}
        anchorId={card.anchorId}
        anchorName={anchorName}
        assetCode={assetCode}
        account={account}
        userName={card.userName}
        userEmail={card.userEmail}
        type={type}
        amount={amount}
      />
    </>
  );
}
