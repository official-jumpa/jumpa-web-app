"use client";

import { useCallback, useRef, useState } from "react";
import { useAuthContext } from "@/components/auth/AuthGuard";
import { useUserProfile } from "@/components/profile/user-profile-provider";
import type { BankCandidate } from "@/lib/bank-candidates";
import {
  type QrConfirmState,
  verifyJumpaRecipient,
} from "@/lib/jumpa-recipient";
import { normalizeJumpaTag, parseQrPayload } from "@/lib/qr-pay";

export type ScanOutcome =
  | { kind: "recipient"; state: QrConfirmState }
  /** `accounts` is null while the banks are being asked, empty when none matched. */
  | {
      kind: "accounts";
      accountNumber: string;
      accounts: BankCandidate[] | null;
    };

const failed = (message: string): ScanOutcome => ({
  kind: "recipient",
  state: { status: "error", message },
});

/** Puts the bank the code names first, so it is the one already picked. */
const issuerFirst = (accounts: BankCandidate[], issuer = "") => {
  const named = ({ bank }: BankCandidate) =>
    Number(bank.toLowerCase().includes(issuer.toLowerCase()));
  return [...accounts].sort((a, b) => named(b) - named(a));
};

async function findAccounts(
  accountNumber: string,
  issuer?: string,
): Promise<ScanOutcome> {
  try {
    const res = await fetch(
      `/api/v1/bank/candidates?accountNumber=${accountNumber}`,
      { cache: "no-store" },
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return failed(json.error || "Couldn't look up this account number.");
    }
    return {
      kind: "accounts",
      accountNumber,
      accounts: issuerFirst(json.accounts ?? [], issuer),
    };
  } catch {
    return failed("Connection error while looking up this account.");
  }
}

/**
 * Turns whatever a QR code says into the next step: a Jumpa recipient to
 * confirm, bank accounts to pick from, or a wallet address handed to `onWallet`.
 */
export function useScanOutcome(onWallet: (address: string) => void) {
  const auth = useAuthContext();
  const { profile } = useUserProfile();
  const ownTag = normalizeJumpaTag(
    profile?.jumpaTag || auth?.user?.jumpaTag || "",
  );
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  /** The latest read; an answer to an earlier or dismissed one is dropped. */
  const latest = useRef(0);

  const clear = useCallback(() => {
    latest.current += 1;
    setOutcome(null);
  }, []);

  const fail = useCallback(
    (message: string) => setOutcome(failed(message)),
    [],
  );

  const read = useCallback(
    async (raw: string) => {
      latest.current += 1;
      const mine = latest.current;
      const settle = (next: ScanOutcome) => {
        if (latest.current === mine) setOutcome(next);
      };
      const parsed = parseQrPayload(raw);

      if (parsed.kind === "wallet") return onWallet(parsed.address);
      if (parsed.kind === "bank") {
        const { accountNumber, issuer } = parsed;
        settle({ kind: "accounts", accountNumber, accounts: null });
        return settle(await findAccounts(accountNumber, issuer));
      }
      if (parsed.kind === "jumpa") {
        settle({ kind: "recipient", state: { status: "verifying" } });
        return settle({
          kind: "recipient",
          state: await verifyJumpaRecipient(parsed, ownTag),
        });
      }
      settle(
        failed(
          "We couldn't find an account number, wallet address or Jumpa tag in this code. You can type it in instead.",
        ),
      );
    },
    [onWallet, ownTag],
  );

  return { outcome, read, fail, clear };
}
