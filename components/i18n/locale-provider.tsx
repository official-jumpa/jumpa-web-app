"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import {
  DEFAULT_LOCALE,
  type Locale,
  type Translations,
} from "@/lib/i18n/locales";

interface LocaleContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

/**
 * The language for everything inside it. Mounted around the chat for now; the rest
 * of the app sits outside it and stays on the default. Changing it is saved to the
 * user's preferences, so it follows them to other devices.
 */
export function LocaleProvider({
  initialLocale,
  children,
}: {
  initialLocale: Locale;
  children: ReactNode;
}) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    fetch("/api/v1/user", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preferences: { language: next } }),
    }).catch((err) => {
      console.warn("[Locale] Could not save the language preference:", err);
    });
  }, []);

  const value = useMemo(() => ({ locale, setLocale }), [locale, setLocale]);
  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
}

const DEFAULT_CONTEXT: LocaleContextValue = {
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
};

/** The current language. Outside a provider it is the default, so shared components work anywhere. */
export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext) ?? DEFAULT_CONTEXT;
}

/** A namespace's dictionary in the current language. */
export function useTranslations<T>(translations: Translations<T>): T {
  return translations[useLocale().locale];
}
