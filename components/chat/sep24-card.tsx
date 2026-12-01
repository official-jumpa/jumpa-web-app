"use client";

import { useState } from "react";
import { DetailBox, DetailRow, RampShell } from "@/components/chat/ramp-parts";
import {
  type Sep24CompletedInfo,
  Sep24Sheet,
} from "@/components/ramps/sep24-sheet";
import { ArrowUpRightIcon } from "@/components/ui/icons/arrow-up-right";
import { CheckIcon } from "@/components/ui/icons/check";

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
  const assetCode = completed?.assetCode || card.assetCode || "ARS";
  const type = card.type || "deposit";
  const amount = completed?.amount || card.amount || "10";
  const account = card.account || "";
  const isDone = Boolean(completed);

  return (
    <>
      <RampShell
        title={type === "withdraw" ? "Partner Withdrawal" : "Partner Deposit"}
        status={isDone ? "Completed" : "Ready"}
        tone={isDone ? "done" : "pending"}
      >
        <DetailBox>
          <DetailRow label="Provider" value={anchorName} />
          <DetailRow
            label="Type"
            value={type === "withdraw" ? "Withdraw" : "Deposit"}
          />
          <DetailRow
            label={isDone ? "Settled" : "Amount"}
            value={`${amount} ${assetCode}`}
          />
          <DetailRow label="Network" value="Stellar" />
          {completed?.txHash ? (
            <div className="flex items-start justify-between gap-3">
              <span className="shrink-0 text-[11px] leading-4 text-jumpa-neutral-400">
                Stellar Tx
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

        <button
          type="button"
          disabled={isDone}
          onClick={() => {
            if (!isDone) setOpen(true);
          }}
          className={
            isDone
              ? "flex h-11 w-full cursor-not-allowed items-center justify-center gap-2 rounded-pill bg-jumpa-alt-400 text-xs leading-4 font-semibold text-jumpa-alt-950 opacity-90"
              : "tap flex h-11 w-full items-center justify-center gap-2 rounded-pill bg-jumpa-primary-600 text-xs leading-4 font-semibold text-jumpa-white active:scale-[0.98]"
          }
        >
          {isDone ? (
            <>
              <CheckIcon className="size-3.5" />
              Completed
            </>
          ) : (
            <>
              Continue
              <ArrowUpRightIcon className="size-3.5" />
            </>
          )}
        </button>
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
