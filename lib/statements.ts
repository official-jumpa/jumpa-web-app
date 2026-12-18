/**
 * Supported account statement currencies and duration ranges.
 */
export const STATEMENT_KINDS = {
  all: { label: "All Transactions", chip: "All" },
  crypto: { label: "Crypto", chip: "Crypto" },
  fiat: { label: "Fiat (NGN)", chip: "Fiat" },
  // Backward compatibility aliases
  general: { label: "All Transactions", chip: "All" },
  usd: { label: "Crypto", chip: "Crypto" },
  ngn: { label: "Fiat (NGN)", chip: "Fiat" },
} as const;

export type StatementKind = "all" | "crypto" | "fiat" | "general" | "usd" | "ngn";

export const STATEMENT_CHIPS: StatementKind[] = ["all", "crypto", "fiat"];

export const MAX_STATEMENT_DAYS = 92; // 3 months max duration

/** Longest address the statement prints; the request schema enforces the same cap. */
export const STATEMENT_ADDRESS_MAX = 200;

/** Anything shorter is not an address a reviewer would accept as proof. */
export const STATEMENT_ADDRESS_MIN = 10;

/** One line from a verified KYC address. The country is left out: the statement prints it on its own. */
export function formatStatementAddress(
  address?: {
    street?: string | null;
    city?: string | null;
    state?: string | null;
    postalCode?: string | null;
  } | null,
): string {
  if (!address) return "";
  return [address.street, address.city, address.state, address.postalCode]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(", ")
    .slice(0, STATEMENT_ADDRESS_MAX);
}

/** The PDF's file name: the reference without its `stmt` prefix. */
export function statementFileName(statementId: string): string {
  return `jumpa-statement-${statementId.replace(/^stmt_?/i, "") || "export"}.pdf`;
}

export function isStatementKind(value: string): value is StatementKind {
  return value in STATEMENT_KINDS;
}

// export function statementTitle(kind: StatementKind): string {
//   const norm = kind === "general" ? "all" : kind === "usd" ? "crypto" : kind === "ngn" ? "fiat" : kind;
//   return `${STATEMENT_KINDS[norm]?.label || "Account"} Statement`;
// }

export function statementHref(kind: StatementKind = "all"): string {
  const norm = kind === "general" ? "all" : kind === "usd" ? "crypto" : kind === "ngn" ? "fiat" : kind;
  return `/profile/settings?section=statements&kind=${norm}`;
}

export const STATEMENT_DURATIONS = [
  { id: "7d", label: "7 Days" },
  { id: "30d", label: "30 Days" },
  { id: "90d", label: "3 Months" },
  { id: "custom", label: "Custom" },
] as const;

export type StatementDuration = (typeof STATEMENT_DURATIONS)[number]["id"];
