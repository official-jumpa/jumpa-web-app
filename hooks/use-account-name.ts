"use client";

import { useEffect, useState } from "react";
import type { BankLookup } from "@/lib/bank-payout";
import { ACCOUNT_NUMBER_MIN, titleCaseName } from "@/lib/transfer";
import { digitsOf } from "@/lib/validation";

/** An account whose holder is already known: scanned, or saved from before. */
export type KnownAccount = { account: string; bank: string; name: string };

type Answer = {
  key: string;
  name?: string;
  internal?: boolean;
  error?: string;
};

const keyOf = (account: string, bank: string) => `${account}|${bank}`;

/**
 * Asks the bank who holds an account once the number is complete and a bank is
 * picked. An answer only counts for the pair it was asked about, so an edited
 * number never keeps the last person's name.
 */
export function useAccountName(
  account: string,
  bank: string,
  known: KnownAccount | null,
): BankLookup {
  const number = digitsOf(account);
  const complete = number.length >= ACCOUNT_NUMBER_MIN && bank !== "";
  const key = keyOf(number, bank);
  const [answer, setAnswer] = useState<Answer>();

  useEffect(() => {
    if (!complete) return;
    const controller = new AbortController();
    const settle = (result: Omit<Answer, "key">) => {
      if (!controller.signal.aborted) setAnswer({ key, ...result });
    };

    (async () => {
      try {
        const res = await fetch(
          `/api/v1/bank?accountNumber=${number}&bank=${encodeURIComponent(bank)}`,
          { signal: controller.signal },
        );
        const data = await res.json();
        settle(
          res.ok && data.success && data.accountName
            ? {
                name: titleCaseName(data.accountName),
                internal: Boolean(data.isInternal),
              }
            : { error: data.error || "Could not verify account name" },
        );
      } catch {
        settle({ error: "Failed to connect to verification service" });
      }
    })();

    return () => controller.abort();
  }, [complete, key, number, bank]);

  if (!complete) return { checking: false, internal: false };

  const settled = answer?.key === key ? answer : undefined;
  const knownName =
    known && keyOf(digitsOf(known.account), known.bank) === key
      ? known.name
      : undefined;
  return {
    checking: !settled,
    name: settled?.name ?? knownName,
    internal: settled?.internal ?? false,
    error: knownName ? undefined : settled?.error,
  };
}
