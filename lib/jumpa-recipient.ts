import type { JumpaRecipient } from "@/lib/jumpa-send";
import {
  formatJumpaHandle,
  normalizeJumpaTag,
  QR_PAY_PREFILL_KEY,
} from "@/lib/qr-pay";

export type QrRequest = { tag: string; amount?: string; currency?: string };

/** What the confirm sheet shows for a scanned Jumpa code. */
export type QrConfirmState =
  | { status: "verifying" }
  | {
      status: "verified";
      recipient: JumpaRecipient;
      amount?: string;
      currency: string;
    }
  | { status: "error"; message: string };

/** Looks a scanned tag up. Resolves to a message rather than throwing. */
export async function verifyJumpaRecipient(
  { tag, amount, currency }: QrRequest,
  ownTag: string,
): Promise<QrConfirmState> {
  if (ownTag && tag === ownTag) {
    return {
      status: "error",
      message:
        "That's your own Jumpa QR code. Share it with someone else to receive payment.",
    };
  }

  const handle = formatJumpaHandle(tag);
  try {
    const res = await fetch(
      `/api/v1/user/lookup?q=${encodeURIComponent(handle)}`,
      { cache: "no-store" },
    );
    const json = await res.json().catch(() => ({}));
    const list: JumpaRecipient[] = Array.isArray(json.data) ? json.data : [];
    // The lookup also suggests similar tags; only the scanned one may be paid.
    const recipient = list.find(
      (person) => person.tag && normalizeJumpaTag(person.tag) === tag,
    );

    if (!res.ok || !recipient) {
      return {
        status: "error",
        message: json.error || `Could not find ${handle} on Jumpa.`,
      };
    }
    return {
      status: "verified",
      recipient,
      amount,
      currency: currency || "NGN",
    };
  } catch {
    return {
      status: "error",
      message: "Connection error while verifying recipient.",
    };
  }
}

/** Hands a verified recipient to /send/jumpa, which reads it once on arrival. */
export function saveQrPrefill(
  state: Extract<QrConfirmState, { status: "verified" }>,
) {
  try {
    sessionStorage.setItem(
      QR_PAY_PREFILL_KEY,
      JSON.stringify({
        recipient: state.recipient,
        amount: state.amount ?? "",
        currency: state.currency,
      }),
    );
  } catch {
    // Private mode; the send screen just opens empty.
  }
}
