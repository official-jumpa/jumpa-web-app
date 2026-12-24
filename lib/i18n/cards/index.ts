import type { Translations } from "@/lib/i18n/locales";
import { type CardsText, en } from "./en";
import { fr } from "./fr";

export type { CardsText };

export const CARDS_TEXT: Translations<CardsText> = { en, fr };
