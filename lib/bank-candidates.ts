import { findPaystackBank, validateAccountNumber } from "@/lib/paystack";

/** One bank that holds the number, and the name on the account there. */
export type BankCandidate = { bank: string; holder: string };

/** Banks that most often share a NUBAN, probed when only an account number is given. */
const CANDIDATE_BANKS = [
  "Aella MFB",
  "OPay",
  "Moniepoint",
  "PalmPay",
  "Kuda",
  "Guaranty Trust Bank",
  "Access Bank",
  "Zenith Bank",
  "First Bank of Nigeria",
  "United Bank For Africa",
];

/** Which of those actually hold the number — a NUBAN is not unique across banks. */
export async function resolveBankCandidates(
  accountNumber: string,
): Promise<BankCandidate[]> {
  let cleanNumber = accountNumber.trim().replace(/\D/g, "");
  if (cleanNumber.startsWith("234") && cleanNumber.length === 13) {
    cleanNumber = cleanNumber.slice(3);
  }
  const found = await Promise.all(
    CANDIDATE_BANKS.map(async (bankName) => {
      const bank = findPaystackBank(bankName);
      if (!bank) return null;
      try {
        const res = await validateAccountNumber(cleanNumber, bank.code);
        const holder = res?.data?.account_name?.trim();
        return res?.status && holder ? { bank: bank.name, holder } : null;
      } catch {
        return null;
      }
    }),
  );
  return found.filter((entry): entry is BankCandidate => Boolean(entry));
}
