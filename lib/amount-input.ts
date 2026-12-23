/**
 * Amounts the way people (and the chat agent) write them, in English or French style:
 *   "5000", "5,000.50", "$1,000", "50k", "1.5m", "5 USDC"   English style
 *   "5 000,50", "5.000,50", "5,50", "1.000.000"              French style
 * Anything that could be read two ways ("0,500", "1,5000") is rejected, so the
 * caller asks again instead of guessing with someone's money.
 */

const MULTIPLIERS: Record<string, number> = { k: 1_000, m: 1_000_000 };

/** What groups thousands: spaces, including the no-break and narrow no-break ones French uses (U+00A0, U+202F), and a Swiss apostrophe. */
const GROUP = `\\s${String.fromCodePoint(0x00a0, 0x202f)}'`;

/** First number in the text, with any k/m straight after it. */
const NUMBER_PART = new RegExp(
  `(\\d[\\d.,${GROUP}]*)(?:\\s*([km])(?![a-z]))?`,
  "i",
);

/** "1,000" / "12,500,000": groups of three after a leading group that isn't zero. */
const GROUPED = (separator: string) =>
  new RegExp(`^[1-9]\\d{0,2}(?:\\${separator}\\d{3})+$`);

/** Spaces only group thousands: "5 000", never "5 10". */
const SPACE_GROUPED = new RegExp(
  `^\\d{1,3}(?:[${GROUP}]\\d{3})+(?:[.,]\\d+)?$`,
);
const HAS_GROUP_SPACE = new RegExp(`[${GROUP}]`);
const GROUP_SPACES = new RegExp(`[${GROUP}]`, "g");

function canonicalDigits(raw: string): string | null {
  const written = raw.trim().replace(/[.,]+$/, "");
  if (HAS_GROUP_SPACE.test(written) && !SPACE_GROUPED.test(written)) {
    return null;
  }
  const digits = written.replace(GROUP_SPACES, "");
  const hasComma = digits.includes(",");
  const hasDot = digits.includes(".");

  if (hasComma && hasDot) {
    // The later separator is the decimal one: "1,000.50" or "1.000,50".
    const decimal =
      digits.lastIndexOf(",") > digits.lastIndexOf(".") ? "," : ".";
    const grouping = decimal === "," ? "." : ",";
    const [whole, fraction, extra] = digits.split(decimal);
    if (extra !== undefined || !GROUPED(grouping).test(whole)) return null;
    return `${whole.split(grouping).join("")}.${fraction}`;
  }

  if (hasComma) {
    if (GROUPED(",").test(digits)) return digits.split(",").join("");
    // A single comma with one or two digits after it is a decimal comma: "5,50".
    if (/^\d+,\d{1,2}$/.test(digits)) return digits.replace(",", ".");
    return null;
  }

  if (hasDot) {
    // Two or more dot-separated groups of three are thousands: "1.000.000".
    if ((digits.match(/\./g) ?? []).length > 1) {
      return GROUPED(".").test(digits) ? digits.split(".").join("") : null;
    }
    return digits;
  }

  return digits;
}

/** The amount as plain digits with a dot decimal ("5000.50"), or null when it can't be read for certain. */
export function normalizeAmount(
  input: string | number | null | undefined,
): string | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "number") {
    return Number.isFinite(input) && input >= 0 ? String(input) : null;
  }

  const match = input.trim().match(NUMBER_PART);
  if (!match) return null;
  const digits = canonicalDigits(match[1]);
  if (digits === null || !/^\d+(?:\.\d+)?$/.test(digits)) return null;

  const multiplier = match[2] ? MULTIPLIERS[match[2].toLowerCase()] : 1;
  return multiplier === 1 ? digits : String(Number(digits) * multiplier);
}

/** The amount as a number, or null when it can't be read for certain. */
export function parseAmountInput(
  input: string | number | null | undefined,
): number | null {
  const digits = normalizeAmount(input);
  return digits === null ? null : Number(digits);
}
