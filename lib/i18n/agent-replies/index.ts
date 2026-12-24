import type { Translations } from "@/lib/i18n/locales";
import { type AgentRepliesText, en } from "./en";
import { fr } from "./fr";

export type { AgentRepliesText };

export const AGENT_REPLIES_TEXT: Translations<AgentRepliesText> = { en, fr };
