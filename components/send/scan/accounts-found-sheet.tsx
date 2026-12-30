"use client";

import { useState } from "react";
import { BankLogo } from "@/components/send/flow/bank-logo";
import { ChoiceRow } from "@/components/send/flow/choice-row";
import { CloseDisc } from "@/components/send/flow/close-disc";
import { Button } from "@/components/ui/button";
import { SheetPortal } from "@/components/ui/sheet-portal";
import type { BankCandidate } from "@/lib/bank-candidates";
import { bankLabel } from "@/lib/bank-logos";
import type { BankPrefill } from "@/lib/bank-prefill";
import { titleCaseName } from "@/lib/transfer";

/** Which bank a scanned account number belongs to; more than one can hold it. */
export function AccountsFoundSheet({
  accountNumber,
  accounts,
  onClose,
  onContinue,
}: {
  accountNumber: string;
  /** Null while the banks are still being asked. */
  accounts: BankCandidate[] | null;
  onClose: () => void;
  onContinue: (account: BankPrefill) => void;
}) {
  const [picked, setPicked] = useState(0);
  const account = accounts?.[picked];
  const count = accounts?.length ?? 0;

  return (
    <SheetPortal look="found" onClose={onClose}>
      <div className="flex items-start justify-between">
        <h2 className="pt-1.25 text-title leading-7 font-bold tracking-jumpa-snug text-jumpa-plum-950">
          {accounts ? "Accounts found" : "Finding accounts"}
        </h2>
        <CloseDisc size="md" onClick={onClose} />
      </div>
      <p
        aria-live="polite"
        className="mt-1 text-sm leading-4.5 tracking-jumpa-snug text-jumpa-plum-500"
      >
        {!accounts
          ? `Checking which banks hold ${accountNumber}.`
          : count === 1
            ? "We found 1 account for this number. Check it's the right one."
            : `We found ${count} accounts for this number. Pick the right one.`}
      </p>

      <div className="mt-7 flex flex-col gap-3">
        {accounts
          ? accounts.map(({ bank, holder }, index) => (
              <ChoiceRow
                key={bank}
                size="lg"
                icon={<BankLogo name={bank} size="md" />}
                title={titleCaseName(holder)}
                detail={`${bankLabel(bank)} • ${accountNumber}`}
                picked={index === picked}
                onPick={() => setPicked(index)}
              />
            ))
          : [0, 1].map((slot) => (
              <span
                key={slot}
                aria-hidden="true"
                className="h-18 animate-pulse rounded-surface bg-jumpa-lavender-60"
              />
            ))}
      </div>

      <div className="mt-15">
        <Button
          variant="send"
          size="send"
          disabled={!account}
          onClick={() =>
            account &&
            onContinue({
              accountNumber,
              bank: account.bank,
              holder: titleCaseName(account.holder),
            })
          }
        >
          Continue
        </Button>
      </div>
    </SheetPortal>
  );
}
