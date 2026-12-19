import { isValidPhone, normalisePhone } from "@/lib/sign-up";

export type PhoneCountry = {
  /** ISO code; also what sign-up stores and what the flag is keyed by. */
  code: string;
  name: string;
  dialCode: string;
  /** Longest local number, without the leading 0. */
  maxDigits: number;
  /** Local number as people write it: the field's placeholder and the display grouping. */
  example?: string;
  /** The leading 0 belongs to the number instead of being dropped after the dial code. */
  keepsLeadingZero?: boolean;
  /** Held at the top of the picker on the tinted rows. */
  pinned?: boolean;
};

/** Countries on the sign-up and phone pickers, in the order they are listed. */
export const PHONE_COUNTRIES: readonly PhoneCountry[] = [
  {
    code: "NG",
    name: "Nigeria",
    dialCode: "+234",
    maxDigits: 10,
    example: "801 234 5678",
    pinned: true,
  },
  {
    code: "GH",
    name: "Ghana",
    dialCode: "+233",
    maxDigits: 9,
    example: "24 123 4567",
    pinned: true,
  },
  { code: "AR", name: "Argentina", dialCode: "+54", maxDigits: 11 },
  { code: "BR", name: "Brazil", dialCode: "+55", maxDigits: 11 },
  { code: "CM", name: "Cameroon", dialCode: "+237", maxDigits: 9 },
  { code: "CN", name: "China", dialCode: "+86", maxDigits: 11 },
  { code: "CO", name: "Colombia", dialCode: "+57", maxDigits: 10 },
  {
    code: "CI",
    name: "Côte d’Ivoire",
    dialCode: "+225",
    maxDigits: 10,
    keepsLeadingZero: true,
  },
  { code: "EG", name: "Egypt", dialCode: "+20", maxDigits: 10 },
  { code: "FR", name: "France", dialCode: "+33", maxDigits: 9 },
  { code: "DE", name: "Germany", dialCode: "+49", maxDigits: 11 },
  { code: "GN", name: "Guinea", dialCode: "+224", maxDigits: 9 },
  { code: "SN", name: "Senegal", dialCode: "+221", maxDigits: 9 },
  { code: "SL", name: "Sierra Leone", dialCode: "+232", maxDigits: 8 },
];

export const DEFAULT_PHONE_COUNTRY = PHONE_COUNTRIES[0];

const MIN_LOCAL_DIGITS = 7;

export function findPhoneCountry(code?: string | null) {
  return PHONE_COUNTRIES.find((country) => country.code === code);
}

/** Lowercase letters only, so "cote d'ivoire" finds "Côte d’Ivoire". */
function searchable(text: string) {
  return text
    .normalize("NFD")
    .replace(/[^a-z ]/gi, "")
    .toLowerCase()
    .trim();
}

/** Countries whose name, or dial code ("233", "+233"), matches the search. */
export function searchPhoneCountries(query: string) {
  const digits = query.replace(/\D/g, "");
  if (digits) {
    return PHONE_COUNTRIES.filter(({ dialCode }) =>
      dialCode.slice(1).startsWith(digits),
    );
  }
  const needle = searchable(query);
  return PHONE_COUNTRIES.filter(({ name }) =>
    searchable(name).includes(needle),
  );
}

/** A number typed with its own country code ("+44…", "0044…") as "+44…", else null. */
export function withOwnDialCode(input: string) {
  const typed = normalisePhone(input).replace(/^00/, "+");
  return typed.startsWith("+") ? typed : null;
}

/** Splits "+233241234567" into Ghana and "241234567"; null when the code is not listed. */
export function splitDialCode(input: string) {
  const full = withOwnDialCode(input);
  if (!full) return null;
  const country = PHONE_COUNTRIES.find(({ dialCode }) =>
    full.startsWith(dialCode),
  );
  return country
    ? { country, local: full.slice(country.dialCode.length) }
    : null;
}

/** What was typed under `country` as "+233241234567", or null when it cannot be a number. */
export function toE164(input: string, country: PhoneCountry) {
  const full = withOwnDialCode(input);
  if (full) return isValidPhone(full) ? full : null;

  const dialDigits = country.dialCode.slice(1);
  let local = input.replace(/\D/g, "");
  // "233241234567": the code typed again without its plus.
  if (local.length > country.maxDigits && local.startsWith(dialDigits)) {
    local = local.slice(dialDigits.length);
  }
  if (!country.keepsLeadingZero) local = local.replace(/^0/, "");

  return local.length >= MIN_LOCAL_DIGITS && local.length <= country.maxDigits
    ? `${country.dialCode}${local}`
    : null;
}

/** "+2348012345678" → "+234 801 234 5678". Codes that are not listed print as stored. */
export function formatPhone(phone: string) {
  const value =
    typeof phone === "string"
      ? phone
      : typeof phone === "number"
        ? String(phone)
        : "";
  if (!value) return "";

  const split = splitDialCode(value);
  if (!split) return value;

  const { country, local } = split;
  const groups = country.example?.split(" ").map((group) => group.length) ?? [];
  if (groups.reduce((sum, size) => sum + size, 0) !== local.length) {
    return `${country.dialCode} ${local}`;
  }
  let at = 0;
  const parts = groups.map((size) => {
    at += size;
    return local.slice(at - size, at);
  });
  return [country.dialCode, ...parts].join(" ");
}
