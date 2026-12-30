"use client";

import Image from "next/image";
import { useState } from "react";
import { CloseDisc } from "@/components/send/flow/close-disc";
import { Button } from "@/components/ui/button";
import { SheetPortal } from "@/components/ui/sheet-portal";
import { cn } from "@/lib/cn";
import { JUMPA_SEND_ASSETS } from "@/lib/jumpa-send";
import { QR_PAY_CURRENCIES, type QrPayCurrency } from "@/lib/qr-pay";
import { sanitiseAmount } from "@/lib/transfer";

export type PayMeAmount = { amount: string; currency: QrPayCurrency };

function CurrencyIcon({ code }: { code: QrPayCurrency }) {
  const icon = JUMPA_SEND_ASSETS.find((asset) => asset.code === code)?.icon;
  return icon ? (
    <Image
      src={icon}
      alt=""
      width={20}
      height={20}
      unoptimized
      className="size-5 shrink-0 rounded-full object-cover"
    />
  ) : null;
}

/** Puts an amount into the Pay Me code, or takes it back out. */
export function SetAmountSheet({
  value,
  onApply,
  onClose,
}: {
  value: PayMeAmount | null;
  /** Null clears the amount. */
  onApply: (next: PayMeAmount | null) => void;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState(value?.amount ?? "");
  const [currency, setCurrency] = useState<QrPayCurrency>(
    value?.currency ?? QR_PAY_CURRENCIES[0],
  );

  return (
    <SheetPortal look="found" onClose={onClose}>
      <div className="flex items-center justify-between">
        <h2 className="text-title leading-7 font-bold tracking-jumpa-snug text-jumpa-plum-950">
          Set Amount
        </h2>
        <CloseDisc size="md" onClick={onClose} />
      </div>

      <div className="mt-5 flex gap-2">
        {QR_PAY_CURRENCIES.map((code) => (
          <button
            key={code}
            type="button"
            aria-pressed={currency === code}
            onClick={() => setCurrency(code)}
            className={cn(
              "tap flex h-11 flex-1 items-center justify-center gap-1.5 rounded-pill text-sm leading-4.5 font-medium transition-[background-color,box-shadow] duration-200 active:scale-95",
              currency === code
                ? "bg-jumpa-lavender-75 text-jumpa-primary-850 inset-ring-[1.5px] inset-ring-jumpa-primary-600"
                : "bg-jumpa-white text-jumpa-plum-500 inset-ring inset-ring-jumpa-lavender-125",
            )}
          >
            <CurrencyIcon code={code} />
            {code}
          </button>
        ))}
      </div>

      <label className="mt-4 flex h-14 items-center gap-2 rounded-pill bg-jumpa-lavender-75 px-6 inset-ring inset-ring-jumpa-lavender-175 focus-within:inset-ring-jumpa-primary-600">
        <span className="text-base leading-5 font-medium tracking-jumpa-snug text-jumpa-plum-500">
          {currency}
        </span>
        <input
          inputMode="decimal"
          value={amount}
          onChange={(event) => setAmount(sanitiseAmount(event.target.value, 2))}
          placeholder="0.00"
          aria-label="Amount to ask for"
          className="min-w-0 flex-1 bg-transparent text-base leading-5 font-medium tracking-jumpa-snug text-jumpa-primary-850 outline-none placeholder:text-jumpa-primary-850/45"
        />
      </label>

      <div className="mt-6 flex gap-3">
        {value ? (
          <Button
            variant="outlineBrand"
            size="send"
            onClick={() => onApply(null)}
          >
            Clear
          </Button>
        ) : null}
        <Button
          variant="send"
          size="send"
          disabled={!(Number(amount) > 0)}
          onClick={() => onApply({ amount, currency })}
        >
          Apply
        </Button>
      </div>
    </SheetPortal>
  );
}
