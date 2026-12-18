"use client";

import { createContext, useContext, useMemo } from "react";
import { translate, type I18nKey } from "@/lib/i18n";
import type { Locale } from "@/lib/types";

interface I18nValue {
  lang: Locale;
  t: (key: I18nKey, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nValue>({ lang: "ja", t: (k, v) => translate("ja", k, v) });

export function I18nProvider({ lang, children }: { lang: Locale; children: React.ReactNode }) {
  const value = useMemo<I18nValue>(() => ({ lang, t: (k, v) => translate(lang, k, v) }), [lang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
