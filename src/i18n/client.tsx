"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Locale } from "./config";
import { interpolate, type T } from "./translate-core";

type Ctx = { locale: Locale; messages: Record<string, string> };
const I18nCtx = createContext<Ctx>({ locale: "en", messages: {} });

/** Provides the active locale and (for Urdu) the catalog to client components. */
export function I18nProvider({ locale, messages, children }: Ctx & { children: ReactNode }) {
  const value = useMemo(() => ({ locale, messages }), [locale, messages]);
  return <I18nCtx.Provider value={value}>{children}</I18nCtx.Provider>;
}

export function useLocale(): Locale {
  return useContext(I18nCtx).locale;
}

export function useT(): T {
  const { messages } = useContext(I18nCtx);
  return useMemo<T>(() => (s, vars) => interpolate(messages[s] ?? s, vars), [messages]);
}

/** Translate a string inside JSX anywhere (server or client tree): <Tr s="Draft" />. */
export function Tr({ s, vars }: { s: string; vars?: Record<string, string | number> }) {
  return <>{useT()(s, vars)}</>;
}
