import type { Translations } from "@/lib/i18n/locales";
import { type AgentCardsText, en } from "./en";
import { fr } from "./fr";

export type { AgentCardsText };

export const AGENT_CARDS_TEXT: Translations<AgentCardsText> = { en, fr };
