import type { Translations } from "@/lib/i18n/locales";
import { type ErrorsText, en } from "./en";
import { fr } from "./fr";

export type { ErrorsText };

export const ERRORS_TEXT: Translations<ErrorsText> = { en, fr };
