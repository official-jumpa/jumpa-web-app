"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { CheckIcon } from "@/components/ui/icons/check";
import { CopyIcon } from "@/components/ui/icons/copy";
import { FLAGS } from "@/lib/flags";
import { triggerHaptic } from "@/lib/haptics";
import { formatNaira } from "@/lib/naira-deposit";

export interface NairaAccountSummary {
  hasAccount: boolean;
  balance: number;
  bankName?: string | null;
  accountNumber?: string | null;
  accountName?: string | null;
}

/**
 * Primary card on Deposit Naira: shows the user's Naira virtual bank account
 * (with 1-tap account number copy) alongside their current NGN balance.
 */
export function NairaBankDetailsCard({
  account,
}: {
  account?: NairaAccountSummary | null;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!account?.accountNumber) return;
    try {
      await navigator.clipboard.writeText(account.accountNumber);
      triggerHaptic("light");
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable in insecure contexts
    }
  };

  if (!account?.hasAccount || !account.accountNumber) {
    return (
      <div className="flex flex-col gap-3 rounded-surface border border-jumpa-neutral-60 bg-jumpa-neutral-50 p-5">
        <div className="flex items-center gap-2.5">
          <Image
            src={FLAGS.NG}
            alt="NGN"
            width={24}
            height={24}
            className="size-6 rounded-full object-cover"
          />
          <span className="text-sm font-semibold text-jumpa-black">
            Naira Bank Account
          </span>
        </div>
        <p className="text-xs leading-4.5 text-jumpa-ink-muted">
          Create your dedicated Naira virtual account to deposit Naira directly
          from any Nigerian bank.
        </p>
        <Link
          href="/ngn-account"
          className="tap inline-flex h-11 items-center justify-center rounded-pill bg-jumpa-primary-600 px-5 text-xs font-semibold text-jumpa-white active:scale-[0.98]"
        >
          Create Naira Account
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 rounded-surface border border-jumpa-neutral-60 bg-jumpa-neutral-50 p-5">
      {/* Header: title + current balance */}
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <Image
            src={FLAGS.NG}
            alt="NGN"
            width={22}
            height={22}
            className="size-5.5 rounded-full object-cover"
          />
          <span className="text-xs font-semibold text-jumpa-black">
            Naira Account
          </span>
        </span>
        <span className="rounded-pill bg-jumpa-white px-2.5 py-1 text-u-2.75 font-semibold text-jumpa-ink ring-1 ring-jumpa-neutral-90">
          Balance · {formatNaira(account.balance)}
        </span>
      </div>

      {/* Unified bank details rows: Account Number, Bank Name, Account Name */}
      <div className="divide-y divide-jumpa-neutral-90 rounded-panel bg-jumpa-white ring-1 ring-jumpa-neutral-90">
        <div className="flex items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-u-2.75 font-medium text-jumpa-ink-muted">
              Account number
            </span>
            <span className="text-xl leading-6 font-semibold tracking-jumpa-snug text-jumpa-black tabular-nums">
              {account.accountNumber}
            </span>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy account number"
            className="tap flex h-9 shrink-0 items-center gap-1.5 rounded-pill bg-jumpa-primary-50 px-3.5 text-xs font-semibold text-jumpa-primary-600 active:scale-95"
          >
            {copied ? (
              <>
                <CheckIcon className="size-3.5" />
                Copied
              </>
            ) : (
              <>
                <CopyIcon className="size-3.5" />
                Copy
              </>
            )}
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 px-4 py-3 text-xs">
          <span className="shrink-0 font-medium text-jumpa-ink-muted">
            Bank name
          </span>
          <span className="text-right font-semibold text-jumpa-black">
            {account.bankName || "—"}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4 px-4 py-3 text-xs">
          <span className="shrink-0 font-medium text-jumpa-ink-muted">
            Account name
          </span>
          <span className="text-right font-semibold text-jumpa-black">
            {account.accountName || "—"}
          </span>
        </div>
      </div>

      <p className="text-u-2.75 leading-4 text-jumpa-ink-muted">
        Transfer from any Nigerian bank to fund your Naira balance instantly.
      </p>
    </div>
  );
}
