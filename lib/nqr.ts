/** Who a bank app's own QR code pays: its account number, and the bank or shop it names. */
export type NqrAccount = { accountNumber: string; issuer?: string };

/** First field of every payment QR in the EMV format banks share. */
const EMV_START = "000201";
const NIGERIAN_SCHEME = "NG.COM.NIBSSPLC.QR";

export const isEmvCode = (text: string) => text.startsWith(EMV_START);

/** Splits an EMV string into its fields: a 2-digit tag, a 2-digit length, then the value. */
function readFields(text: string): Map<string, string> {
  const fields = new Map<string, string>();
  let at = 0;
  while (at + 4 <= text.length) {
    const start = at + 4;
    const length = Number(text.slice(at + 2, start));
    if (!Number.isInteger(length) || start + length > text.length) break;
    fields.set(text.slice(at, at + 2), text.slice(start, start + length));
    at = start + length;
  }
  return fields;
}

/** Reads a Nigerian bank QR; null when it carries a merchant number instead of an account. */
export function readNqrAccount(text: string): NqrAccount | null {
  const fields = readFields(text);
  const scheme = readFields(fields.get("26") ?? "");
  if (scheme.get("00") !== NIGERIAN_SCHEME) return null;

  // "A" marks an account number; merchant numbers start with other letters.
  const accountNumber = scheme.get("01")?.match(/^A(\d{10})$/)?.[1];
  if (!accountNumber) return null;

  const issuer = fields.get("59")?.trim();
  return issuer ? { accountNumber, issuer } : { accountNumber };
}
