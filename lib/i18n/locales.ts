/**
 * Every language the app speaks. To add one: give it an entry here, then a
 * dictionary file in each `lib/i18n/<namespace>/` folder (TypeScript lists any
 * namespace still missing it). See lib/i18n/README.md.
 */
export const LOCALES = {
  en: { name: "English", nativeName: "English", intl: "en-NG" },
  fr: { name: "French", nativeName: "Français", intl: "fr-FR" },
} as const;

export type Locale = keyof typeof LOCALES;

export const DEFAULT_LOCALE: Locale = "en";

/** Codes as a non-empty tuple, the shape zod and Mongoose enums want. */
export const LOCALE_CODES = Object.keys(LOCALES) as [Locale, ...Locale[]];

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && Object.hasOwn(LOCALES, value);
}

/** A stored or requested value as a locale, falling back to the default. */
export function toLocale(value: unknown): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** One dictionary per locale; a missing language is a type error. */
export type Translations<T> = Record<Locale, T>;
