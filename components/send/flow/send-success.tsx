"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { type CSSProperties, type ReactNode, useState } from "react";
import { PickerSheet } from "@/components/send/flow/picker-sheet";
import { ReviewCard } from "@/components/send/flow/review-card";
import { ReceiptSheet } from "@/components/transactions/receipt-sheet";
import { Button } from "@/components/ui/button";
import { CornerUpLeftIcon } from "@/components/ui/icons/corner-up-left";
import { DownloadIcon } from "@/components/ui/icons/download";
import { ShieldCheckIcon } from "@/components/ui/icons/shield-check";
import { newReference, type ReceiptRow } from "@/lib/receipt";
import { formatTxTimestamp } from "@/lib/wallet";

const HOME = "/home";

const ACTION =
  "tap flex h-13 flex-1 items-center gap-2 rounded-tile bg-jumpa-neutral-50 px-3.5 text-left text-sm leading-4.5 font-medium text-jumpa-black active:scale-[0.98] min-[360px]:whitespace-nowrap";

type Open = "download" | "share" | "details" | null;

/** Last screen of a bank or crypto send. */
export function SendSuccess({
  title = "Successful",
  amount,
  subAmount,
  note,
  extra,
  details,
  receiptRows,
}: {
  title?: string;
  amount: string;
  /** The other side of a conversion. */
  subAmount?: string;
  note?: ReactNode;
  /** Sits above the receipt actions, e.g. the transaction hash. */
  extra?: ReactNode;
  /** Shown by "More details". */
  details: readonly ReceiptRow[];
  /** Printed on the receipt; the details when left out. */
  receiptRows?: ReceiptRow[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState<Open>(null);
  const [receipt] = useState(() => ({
    reference: newReference("JMP"),
    title,
    amount,
    status: title,
    timestamp: formatTxTimestamp(Date.now()),
    rows: receiptRows ?? [...details],
  }));

  // `replace`, never a history step: going back would re-enter the form just sent.
  const goHome = () => {
    router.replace(HOME);
    router.refresh();
  };
  const close = () => setOpen(null);

  return (
    <div className="flex min-h-dvh flex-col px-4.5 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+clamp(2.125rem,11dvh,5.5rem))]">
      <header className="flex h-6 shrink-0 animate-fade items-center justify-between">
        <button
          type="button"
          onClick={goHome}
          className="tap flex items-center gap-2 text-base leading-5 font-medium text-jumpa-primary-950 active:scale-95"
        >
          <CornerUpLeftIcon className="size-6" />
          Back
        </button>
        <Image
          src="/logo/wordmark/purple.png"
          alt="Jumpa"
          width={384}
          height={80}
          className="h-5.25 w-24"
        />
      </header>

      <div className="mt-15.5 flex flex-col items-center text-center">
        {/* The export carries the glow bleed; negative margins collapse it to the badge. */}
        <Image
          src="/images/transfer/payment-success.svg"
          alt=""
          width={199}
          height={250}
          priority
          className="-mt-2 -mb-27 h-64 w-51 max-w-none animate-land"
        />
        <h1
          className="stagger mt-4.5 animate-rise text-lg leading-6 font-medium text-jumpa-black"
          style={{ "--i": 3 } as CSSProperties}
        >
          {title}
        </h1>
        <p
          className="stagger mt-4 animate-rise text-4xl leading-11 font-bold tracking-jumpa-snug text-jumpa-black"
          style={{ "--i": 4 } as CSSProperties}
        >
          {amount}
        </p>
        {subAmount ? (
          <p
            className="stagger animate-rise text-base leading-5 font-medium text-jumpa-plum-500"
            style={{ "--i": 5 } as CSSProperties}
          >
            {subAmount}
          </p>
        ) : null}
        {note ? (
          <p
            className="stagger mt-2 max-w-75 animate-rise text-xs leading-4.5 text-jumpa-plum-500"
            style={{ "--i": 5 } as CSSProperties}
          >
            {note}
          </p>
        ) : null}
      </div>

      <div
        className="stagger mt-auto flex animate-rise flex-col pt-8"
        style={{ "--i": 6 } as CSSProperties}
      >
        {extra ? <div className="mb-2.75">{extra}</div> : null}
        <button
          type="button"
          onClick={() => setOpen("download")}
          className="tap flex h-16 items-center gap-2 rounded-surface bg-jumpa-neutral-50 px-6 text-sm leading-4.5 font-medium text-jumpa-black active:scale-[0.99]"
        >
          <DownloadIcon className="size-6 text-jumpa-primary-600" />
          Download Receipt
        </button>
        <div className="mt-4.5 flex h-17.5 items-center gap-2 rounded-card border border-jumpa-neutral-100 p-2.25">
          <button
            type="button"
            onClick={() => setOpen("share")}
            className={ACTION}
          >
            <ShieldCheckIcon className="size-6 text-jumpa-primary-600" />
            Share Receipt
          </button>
          <button
            type="button"
            onClick={() => setOpen("details")}
            className={ACTION}
          >
            <ShieldCheckIcon className="size-6 text-jumpa-primary-600" />
            More details
          </button>
        </div>
        <div className="mt-4.5">
          <Button variant="gradient" size="lg" onClick={goHome}>
            Back to home
          </Button>
        </div>
      </div>

      {open === "download" || open === "share" ? (
        <ReceiptSheet receipt={receipt} mode={open} onClose={close} />
      ) : null}
      {open === "details" ? (
        <PickerSheet title="Transfer details" onClose={close}>
          <ReviewCard rows={details} ruled />
        </PickerSheet>
      ) : null}
    </div>
  );
}
