import { LOCALE_CODES, type Translations } from "@/lib/i18n/locales";
import { en } from "./en";
import { fr } from "./fr";
import type { IntentPatterns } from "./types";

export type { IntentPatterns } from "./types";

export const INTENTS: Translations<IntentPatterns> = { en, fr };

/**
 * Whether the text says this in any language the app speaks. Every language is
 * checked, not just the chosen one: people often type in another.
 */
export function saysAny(kind: keyof IntentPatterns, text: string): boolean {
  return LOCALE_CODES.some((locale) => INTENTS[locale][kind].test(text));
}
