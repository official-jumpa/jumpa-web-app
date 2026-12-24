"use client";

import { AgentAvatar } from "@/components/chat/agent-avatar";
import { useTranslations } from "@/components/i18n/locale-provider";
import { CHAT_TEXT } from "@/lib/i18n/chat";

/** Opening state, before anything has been said. */
export function ChatIntro({ title }: { title?: string } = {}) {
  const t = useTranslations(CHAT_TEXT).intro;

  return (
    /* 118px from the viewport top in the design, less the 51px header above it. */
    <div className="flex flex-col px-4.5 pt-[67px]">
      <AgentAvatar />

      <h1 className="mt-10 text-[38px] leading-10 font-medium text-jumpa-black">
        {title ?? t.title}
      </h1>
    </div>
  );
}
