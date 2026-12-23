import type { Translations } from "@/lib/i18n/locales";
import { type ChatText, en } from "./en";
import { fr } from "./fr";

export type { ChatText };

export const CHAT_TEXT: Translations<ChatText> = { en, fr };
