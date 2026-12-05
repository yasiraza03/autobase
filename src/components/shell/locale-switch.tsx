"use client";

import { useTransition } from "react";
import { cn } from "@/lib/text";
import { LOCALE_COOKIE, LOCALE_META, LOCALES, type Locale } from "@/i18n/config";
import { useLocale, useT } from "@/i18n/client";
import { saveLocaleAction } from "./locale-actions";

/** Saves the language on this device (and on the account when signed in), then reloads in the new direction. */
export function useSwitchLocale() {
  const current = useLocale();
  const [pending, start] = useTransition();
  const choose = (l: Locale) => {
    if (l === current) return;
    document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
    start(async () => {
      await saveLocaleAction(l).catch(() => undefined);
      window.location.reload();
    });
  };
  return { current, pending, choose };
}

/** English ⇄ اردو segmented control (used in app headers and settings). */
export function LocaleSwitch({ className }: { className?: string }) {
  const t = useT();
  const { current, pending, choose } = useSwitchLocale();
  return (
    <div role="radiogroup" aria-label={t("Language")} className={cn("inline-flex rounded-sm border border-border bg-surface-2 p-0.5", pending && "opacity-60", className)}>
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          role="radio"
          aria-checked={current === l}
          lang={l}
          onClick={() => choose(l)}
          className={cn(
            "h-7 rounded-sm px-2.5 text-[12.5px] font-medium text-subtle transition-colors hover:text-fg",
            l === "ur" && "font-[family-name:var(--font-naskh)] text-[13px]",
            current === l && "bg-surface text-fg shadow-card",
          )}
        >
          {l === "en" ? "EN" : LOCALE_META.ur.label}
        </button>
      ))}
    </div>
  );
}
