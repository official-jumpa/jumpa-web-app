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

/** What the sheet says for the number of banks that matched; none yet while they are being asked. */
function heading(accountNumber: string, count?: number) {
  if (count === undefined) {
    return {
      title: "Finding accounts",
      note: `Checking which banks hold ${accountNumber}.`,
    };
  }
  if (count === 0) {
    return {
      title: "Pick the bank",
      note: `We couldn't tell which bank holds ${accountNumber}. Continue and pick it yourself.`,
    };
  }
  return {
    title: "Accounts found",
    note:
      count === 1
        ? "We found 1 account for this number. Check it's the right one."
        : `We found ${count} accounts for this number. Pick the right one.`,
  };
}

/** Which bank a scanned account number belongs to; more than one can hold it. */
export function AccountsFoundSheet({
  accountNumber,
  accounts,
  onClose,
  onContinue,
}: {
  accountNumber: string;
  /** Null while the banks are still being asked, empty when none matched. */
  accounts: BankCandidate[] | null;
  onClose: () => void;
  onContinue: (account: BankPrefill) => void;
}) {
  const [picked, setPicked] = useState(0);
  const { title, note } = heading(accountNumber, accounts?.length);
  /** With no match the number still goes on to the form, where the bank is picked by hand. */
  const account = accounts?.[picked] ?? (accounts && { bank: "", holder: "" });

  return (
    <SheetPortal look="found" onClose={onClose}>
      <div className="flex items-start justify-between">
        <h2 className="pt-1.25 text-title leading-7 font-bold tracking-jumpa-snug text-jumpa-plum-950">
          {title}
        </h2>
        <CloseDisc size="md" onClick={onClose} />
      </div>
      <p
        aria-live="polite"
        className="mt-1 text-sm leading-4.5 tracking-jumpa-snug text-jumpa-plum-500"
      >
        {note}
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
