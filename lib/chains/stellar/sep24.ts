import { formatOneLineError } from "@/lib/utils/api-best-practices";

export interface Sep24AssetInfo {
  enabled: boolean;
  min_amount?: number;
  max_amount?: number;
  fee_fixed?: number;
  fee_percent?: number;
  fee_minimum?: number;
}

export interface Sep24InfoResponse {
  deposit?: Record<string, Sep24AssetInfo>;
  withdraw?: Record<string, Sep24AssetInfo>;
  fee?: { enabled: boolean };
  features?: {
    account_creation?: boolean;
    claimable_balances?: boolean;
  };
}

export interface Sep24InteractiveResponse {
  type: "interactive_customer_info_needed";
  url: string;
  id: string;
}

export interface Sep24TransactionRecord {
  id: string;
  kind: "deposit" | "withdrawal";
  status: string;
  status_eta?: number | null;
  more_info_url?: string | null;
  amount_in?: string | null;
  amount_in_asset?: string | null;
  amount_out?: string | null;
  amount_out_asset?: string | null;
  amount_fee?: string | null;
  amount_fee_asset?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  stellar_transaction_id?: string | null;
  external_transaction_id?: string | null;
  withdraw_anchor_account?: string | null;
  withdraw_memo?: string | null;
  withdraw_memo_type?: "text" | "id" | "hash" | string | null;
  message?: string | null;
  refunded?: boolean;
}

/**
 * Queries the anchor's public `GET /info` endpoint to discover supported
 * deposit/withdrawal assets, limits, and fees.
 */
export async function getSep24Info(
  transferServerSep24: string,
): Promise<Sep24InfoResponse> {
  const url = `${transferServerSep24.replace(/\/$/, "")}/info`;
  const res = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => null)) as Sep24InfoResponse | null;
  if (!res.ok || !data) {
    throw new Error(`SEP-24 /info failed (${res.status})`);
  }
  return data;
}

/**
 * Initiates a SEP-24 hosted interactive deposit or withdrawal session.
 * Returns the anchor's interactive webview URL and native transaction ID.
 */
export async function initiateSep24Interactive(params: {
  transferServerSep24: string;
  jwt: string;
  type: "deposit" | "withdraw";
  assetCode: string;
  account: string;
  amount?: string;
  email?: string;
  lang?: string;
}): Promise<Sep24InteractiveResponse> {
  const base = params.transferServerSep24.replace(/\/$/, "");
  const endpoint = `${base}/transactions/${params.type}/interactive`;

  const body: Record<string, string> = {
    asset_code:
      params.assetCode.toUpperCase() === "XLM" ? "native" : params.assetCode,
    account: params.account,
    lang: params.lang || "en",
  };
  if (params.amount && Number(params.amount) > 0) {
    body.amount = String(params.amount);
  }
  if (params.email) {
    body.email_address = params.email;
  }

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${params.jwt}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    throw new Error(
      `SEP-24 interactive request failed: ${formatOneLineError(err)}`,
    );
  }

  const data = (await res.json().catch(() => null)) as
    | (Partial<Sep24InteractiveResponse> & { error?: string })
    | null;

  if (!res.ok || !data?.url || !data?.id) {
    throw new Error(
      data?.error ||
        `Anchor rejected SEP-24 ${params.type} (${res.status})`,
    );
  }

  return {
    type: "interactive_customer_info_needed",
    url: data.url,
    id: data.id,
  };
}

/**
 * Fetches the live status of a SEP-24 transaction from the anchor.
 */
export async function getSep24Transaction(params: {
  transferServerSep24: string;
  jwt: string;
  id: string;
}): Promise<Sep24TransactionRecord> {
  const base = params.transferServerSep24.replace(/\/$/, "");
  const url = `${base}/transaction?id=${encodeURIComponent(params.id)}`;

  const res = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${params.jwt}`,
    },
    signal: AbortSignal.timeout(10_000),
  });

  const data = (await res.json().catch(() => null)) as {
    transaction?: Sep24TransactionRecord;
    error?: string;
  } | null;

  if (!res.ok || !data?.transaction) {
    throw new Error(
      data?.error || `Failed to query SEP-24 transaction (${res.status})`,
    );
  }

  return data.transaction;
}

/**
 * Maps a SEP-24 anchor transaction status into Jumpa's unified Transaction ledger status.
 */
export function mapSep24StatusToLedgerStatus(
  anchorStatus: string,
): "PENDING" | "CONFIRMED" | "FAILED" | "CANCELLED" {
  switch (anchorStatus) {
    case "completed":
      return "CONFIRMED";
    case "error":
    case "expired":
    case "no_market":
    case "too_small":
    case "too_large":
      return "FAILED";
    case "refunded":
      return "CANCELLED";
    default:
      return "PENDING";
  }
}
