import type { Translations } from "@/lib/i18n/locales";
import { type CommonText, en } from "./en";
import { fr } from "./fr";

export type { CommonText };

export const COMMON_TEXT: Translations<CommonText> = { en, fr };
