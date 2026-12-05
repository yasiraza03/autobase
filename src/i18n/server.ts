import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, LOCALE_META, type Locale } from "./config";
import { translator, type T } from "./translate";

/** The visitor's language: their saved choice (cookie), else the browser's, else English. */
export const getLocale = cache(async (): Promise<Locale> => {
  const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(saved)) return saved;
  const accept = (await headers()).get("accept-language") ?? "";
  if (/^\s*ur\b/i.test(accept)) return "ur";
  return DEFAULT_LOCALE;
});

export async function getT(): Promise<T> {
  return translator(await getLocale());
}

export async function getDir(): Promise<"ltr" | "rtl"> {
  return LOCALE_META[await getLocale()].dir;
}
