import type { Locale } from "./config";
import { UR } from "./ur";

import { interpolate, type T, type Vars } from "./translate-core";

export { interpolate, type T, type Vars };

/** English source text → translated text (falls back to English when a translation is missing). */
export function translate(locale: Locale, s: string, vars?: Vars): string {
  const out = locale === "ur" ? (UR[s] ?? s) : s;
  return interpolate(out, vars);
}

export function translator(locale: Locale): T {
  return (s, vars) => translate(locale, s, vars);
}
