export type BankBrand = {
  /** Short name the pickers show in place of the registry's full one. */
  label: string;
  logo: string;
  /** How the artwork sits in its round disc: edge to edge, or inset on white. */
  fit: "cover" | "inset";
  match: RegExp;
};

/** Banks we hold a logo for, in the order the picker lists them first. */
const BANK_BRANDS: readonly BankBrand[] = [
  {
    label: "Opay",
    logo: "/images/banks/opay.webp",
    fit: "inset",
    match: /^opay\b/i,
  },
  {
    label: "Kuda",
    logo: "/images/banks/kuda.webp",
    fit: "cover",
    match: /^kuda\b/i,
  },
  {
    label: "Moniepoint",
    logo: "/images/banks/moniepoint.webp",
    fit: "cover",
    match: /^moniepoint\b/i,
  },
  {
    label: "UBA",
    logo: "/images/banks/uba.webp",
    fit: "cover",
    match: /^(united bank for africa|uba$)/i,
  },
  {
    label: "Access Bank",
    logo: "/images/banks/access.webp",
    fit: "inset",
    match: /^access bank\b/i,
  },
  {
    label: "GTBank",
    logo: "/images/banks/gtbank.webp",
    fit: "cover",
    match: /^(gtbank|guaranty trust bank)\b/i,
  },
  {
    label: "First Bank",
    logo: "/images/banks/first-bank.webp",
    fit: "cover",
    match: /^first bank of nigeria\b/i,
  },
];

export const bankBrand = (name: string): BankBrand | undefined =>
  BANK_BRANDS.find((brand) => brand.match.test(name.trim()));

/** Name to show for a bank; the registry's own name still goes to the API. */
export const bankLabel = (name: string): string =>
  bankBrand(name)?.label ?? name;

/** The banks people pick most, ahead of the rest in their existing order. */
export function popularBanksFirst(names: readonly string[]): string[] {
  const popular = BANK_BRANDS.flatMap(
    (brand) => names.find((name) => brand.match.test(name)) ?? [],
  );
  const picked = new Set(popular);
  return [...popular, ...names.filter((name) => !picked.has(name))];
}
