"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  readSavedLocale,
  setCurrentLocale,
  translate,
  writeSavedLocale,
  type Locale,
  type MessageKey,
} from "./i18n";

interface LocaleContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: (key: MessageKey, params?: Record<string, string | number>) => string;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function browserLocale(): Locale {
  return navigator.language?.toLowerCase().startsWith("zh") ? "zh" : "en";
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  // "zh" on the server and first client render, then the saved choice (or the
  // browser's language) before paint, so server markup hydrates cleanly.
  const [locale, setLocaleState] = useState<Locale>("zh");

  useIsomorphicLayoutEffect(() => {
    const next = readSavedLocale() ?? browserLocale();
    setLocaleState(next);
    setCurrentLocale(next);
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    setCurrentLocale(next);
    writeSavedLocale(next);
  }, []);

  useIsomorphicLayoutEffect(() => {
    setCurrentLocale(locale);
    document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
  }, [locale]);

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale,
      t: (key, params) => translate(locale, key, params),
    }),
    [locale, setLocale],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

const fallback: LocaleContextValue = {
  locale: "zh",
  setLocale: () => {},
  t: (key, params) => translate("zh", key, params),
};

/** Current UI language. Falls back to Chinese outside a LocaleProvider. */
export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext) ?? fallback;
}
