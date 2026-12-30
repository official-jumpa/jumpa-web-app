const KEY = "jumpa_bank_send_prefill";

/** An account carried from the scanner into the bank form. */
export type BankPrefill = {
  accountNumber: string;
  /** Both empty when no bank matched, so the sender picks it. */
  bank: string;
  holder: string;
};

export function saveBankPrefill(account: BankPrefill) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(account));
  } catch {
    // Private mode; the form just opens empty.
  }
}

/** Reads the account once, so coming back to the form later starts clean. */
export function takeBankPrefill(): BankPrefill | null {
  try {
    const saved = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    const account = saved ? JSON.parse(saved) : null;
    return account?.accountNumber ? account : null;
  } catch {
    return null;
  }
}
