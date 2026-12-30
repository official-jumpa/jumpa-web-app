import { bankBrand, popularBanksFirst } from "@/lib/bank-logos";
import { NAIRA_NETWORK } from "@/lib/bank-payout";

/**
 * Banks the rail for `network` pays out to, popular ones first. Imported on
 * demand: each registry holds about 800 banks.
 */
export async function loadBankNames(network: string): Promise<string[]> {
  const banks =
    network === NAIRA_NETWORK
      ? (await import("@/lib/constants/nigerian-banks")).nigerianBanks
      : (await import("@/lib/NigerianBanks")).supportedBanks;
  return popularBanksFirst([...new Set(banks.map((bank) => bank.name))]);
}

/** Drops the words the registries disagree on: "Kuda MFB" and "Kuda Microfinance Bank" are one bank. */
const plainName = (name: string) =>
  name
    .toLowerCase()
    .replace(/microfinance bank|\b(mfb|plc|limited|ltd|bank)\b/g, "")
    .replace(/[^a-z0-9]/g, "");

/**
 * The entry in `names` for a bank another registry spells its own way. Undefined
 * when nothing clearly matches, so the sender picks it rather than us guessing.
 */
export function matchBank(
  name: string,
  names: readonly string[],
): string | undefined {
  const wanted = name.trim().toLowerCase();
  const exact = names.find((entry) => entry.toLowerCase() === wanted);
  if (exact) return exact;

  const brand = bankBrand(name);
  if (brand) return names.find((entry) => brand.match.test(entry));

  const plain = plainName(name);
  const alike = plain
    ? names.filter((entry) => plainName(entry) === plain)
    : [];
  return alike.length === 1 ? alike[0] : undefined;
}
