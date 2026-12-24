import { LOCALES, type Locale } from "./locales";

/** A date or time in the conventions of `locale`. */
export function formatDate(
  value: Date | string | number,
  locale: Locale,
  options?: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(LOCALES[locale].intl, options).format(
    new Date(value),
  );
}
