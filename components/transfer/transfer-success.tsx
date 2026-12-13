"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useState } from "react";
import { ReceiptSheet } from "@/components/transactions/receipt-sheet";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Button } from "@/components/ui/button";
import { ShareArrowIcon } from "@/components/ui/icons/share-arrow";
import { ShieldCheckIcon } from "@/components/ui/icons/shield-check";
import { cn } from "@/lib/cn";
import { newReference, type ReceiptRow } from "@/lib/receipt";
import { formatTxTimestamp } from "@/lib/wallet";

const ACTION =
  "tap flex h-13 flex-1 items-center justify-center gap-2 rounded-tile bg-jumpa-neutral-50 " +
  "text-base leading-4 font-medium text-jumpa-black active:scale-[0.98]";

/**
 * Terminal screen for every transfer. "More details" reveals the receipt, which
 * is the second frame the design draws for this screen.
 */
export function TransferSuccess({
  back,
  amount,
  subAmount,
  title = "Payment Successful",
  note,
  details,
  ctaLabel = "Go to Home",
  ctaHref = "/home",
  /** Swap puts its title above the amount; the send flows put it below. */
  titleFirst,
  actionsFirst,
  actions: actionsOverride,
  compact,
  onShare,
  receiptRows,
  reference,
  onBack,
}: {
  back: string;
  amount: string;
  /** The other side of a conversion, when a flow has one. */
  subAmount?: string;
  title?: string;
  note?: ReactNode;
  /** Receipt rows revealed by "More details". */
  details?: ReactNode;
  ctaLabel?: string;
  ctaHref?: string;
  titleFirst?: boolean;
  /** Swap draws the action row above the receipt; the send flows below. */
  actionsFirst?: boolean;
  /** Replaces the More details / Share pair, as the bill flows do. */
  actions?: ReactNode;
  /** The savings receipts draw a 32px amount under a 16px title. */
  compact?: boolean;
  onShare?: () => void;
  /** What Share puts on the receipt, under the amount and title. */
  receiptRows?: ReceiptRow[];
  /** Provider or transaction reference; a stamped one is made when absent. */
  reference?: string;
  /** Steps back through a host that keeps its own stack, instead of replacing to `back`. */
  onBack?: () => void;
}) {
  const router = useRouter();
  const [showDetails, setShowDetails] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [receipt] = useState(() => ({
    reference: reference || newReference("JMP"),
    title,
    amount,
    status: title,
    timestamp: formatTxTimestamp(Date.now()),
    rows: receiptRows ?? [{ label: "Amount", value: amount }],
  }));

  const heading = (
    <p
      className={
        compact
          ? "text-[32px] leading-8.5 font-bold text-jumpa-black"
          : "text-[54px] leading-14.5 font-bold text-jumpa-black"
      }
    >
      {amount}
    </p>
  );
  const caption = (
    <p
      className={
        compact
          ? "text-base font-medium text-jumpa-black"
          : "text-xl leading-6.75 font-medium text-jumpa-black"
      }
    >
      {title}
    </p>
  );

  const converted = subAmount ? (
    <p className="text-base leading-5 font-medium text-jumpa-neutral-425">
      {subAmount}
    </p>
  ) : null;

  const slot = showDetails && details ? details : null;

  // `undefined` takes the default pair; `null` is a deliberate "no actions",
  // which the statement receipt uses — there is nothing to open or share.
  const actions =
    actionsOverride !== undefined ? (
      actionsOverride
    ) : (
      <div className="flex h-17.5 items-center gap-2 rounded-card border border-jumpa-neutral-100 p-2.25">
        {showDetails ? null : (
          <button
            type="button"
            onClick={() => setShowDetails(true)}
            disabled={!details}
            className={`${ACTION} disabled:opacity-50`}
          >
            <ShieldCheckIcon className="size-6 text-jumpa-primary-600" />
            More details
          </button>
        )}
        <button
          type="button"
          onClick={onShare ?? (() => setSharing(true))}
          className={ACTION}
        >
          <ShareArrowIcon className="size-6 text-jumpa-primary-600" />
          Share
        </button>
      </div>
    );

  return (
    <div className="flex min-h-dvh flex-col px-4.5 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
      {/* `replace`, never a history step: stepping back from a receipt would
          re-enter the form that was just submitted. */}
      <ScreenHeader
        back={back}
        round
        onBack={
          onBack ??
          (() => {
            router.replace(back);
            router.refresh();
          })
        }
        action={
          <Image
            src="/logo/wordmark/purple.png"
            alt="Jumpa"
            width={384}
            height={80}
            className="h-5.25 w-24"
          />
        }
      />

      <div className="mt-11.5 flex flex-col items-center text-center">
        {/* The export carries the glow bleed; negative margins collapse it to the badge. */}
        <Image
          src="/images/transfer/payment-success.svg"
          alt=""
          width={199}
          height={250}
          priority
          className="-mt-7.75 -mb-20.5 h-62.5 w-49.75 max-w-none"
        />

        <div
          className={cn(
            "mt-8.75 flex flex-col items-center",
            compact ? "gap-4" : "gap-1",
          )}
        >
          {titleFirst ? caption : heading}
          {titleFirst ? heading : caption}
          {converted}
          {note ? (
            <div
              className={
                compact
                  ? "max-w-53.5 text-xs leading-4 font-medium text-jumpa-black"
                  : "text-xs leading-5 text-jumpa-black"
              }
            >
              {note}
            </div>
          ) : null}
        </div>
      </div>

      {/* mt-auto alone: any top padding here pushes the receipt state off screen. */}
      <div className="mt-auto flex flex-col gap-4.5">
        {actionsFirst ? actions : slot}
        {actionsFirst ? slot : actions}

        <Button
          variant="gradient"
          size="lg"
          onClick={() => {
            router.replace(ctaHref);
            router.refresh();
          }}
        >
          {ctaLabel}
        </Button>
      </div>

      {sharing ? (
        <ReceiptSheet
          receipt={receipt}
          mode="share"
          onClose={() => setSharing(false)}
        />
      ) : null}
    </div>
  );
}
