/** Supported interface languages. English is the source language; Urdu is a full translation. */
export const LOCALES = ["en", "ur"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "ab_locale";

export const LOCALE_META: Record<Locale, { label: string; dir: "ltr" | "rtl"; intl: string }> = {
  en: { label: "English", dir: "ltr", intl: "en-PK" },
  ur: { label: "اردو", dir: "rtl", intl: "ur-PK" },
};

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}
