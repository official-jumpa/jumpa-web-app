"use client";

import { useEffect, useRef, useState } from "react";
import { CHAT_CONTROL } from "@/components/chat/chat-header";
import { useLocale, useTranslations } from "@/components/i18n/locale-provider";
import { CheckIcon } from "@/components/ui/icons/check";
import { GlobeIcon } from "@/components/ui/icons/globe";
import { CHAT_TEXT } from "@/lib/i18n/chat";
import { LOCALE_CODES, LOCALES } from "@/lib/i18n/locales";

/** Globe on the chat header; opens a list of every language the app speaks, the current one ticked. */
export function ChatLanguageMenu() {
  const { locale, setLocale } = useLocale();
  const t = useTranslations(CHAT_TEXT).header;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t.language}: ${LOCALES[locale].nativeName}`}
        className={`${CHAT_CONTROL} size-10`}
      >
        <GlobeIcon className="size-5 text-jumpa-primary-600" />
      </button>

      {open ? (
        <div
          role="menu"
          aria-label={t.language}
          className="absolute top-12 right-0 w-44 animate-drop-in overflow-hidden rounded-2xl bg-jumpa-white/95 p-1.5 shadow-2xl ring-1 ring-jumpa-black/6 backdrop-blur-xl"
        >
          {LOCALE_CODES.map((code) => {
            const active = code === locale;
            return (
              <button
                key={code}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                lang={code}
                onClick={() => {
                  setOpen(false);
                  if (!active) setLocale(code);
                }}
                className={`flex h-11 w-full items-center justify-between gap-2 rounded-xl px-3 text-left text-sm leading-4.5 tap ${
                  active
                    ? "bg-jumpa-primary-50 font-semibold text-jumpa-primary-950"
                    : "font-medium text-jumpa-black hover:bg-jumpa-neutral-95"
                }`}
              >
                {LOCALES[code].nativeName}
                {active ? (
                  <CheckIcon className="size-4 text-jumpa-primary-600" />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
