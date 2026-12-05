"use client";

import { useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/text";
import { THEME_COOKIE, type ThemePref } from "@/lib/theme";
import { useT } from "@/i18n/client";
import { msg } from "@/i18n/msg";

function subscribe(cb: () => void) {
  const obs = new MutationObserver(cb);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme-pref"] });
  return () => obs.disconnect();
}
const read = () => (document.documentElement.getAttribute("data-theme-pref") as ThemePref | null) ?? "system";

export function setTheme(pref: ThemePref) {
  const d = document.documentElement;
  d.setAttribute("data-theme-pref", pref);
  const dark = pref === "dark" || (pref === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  d.setAttribute("data-theme", dark ? "dark" : "light");
  document.cookie = `${THEME_COOKIE}=${pref}; path=/; max-age=31536000; samesite=lax`;
}

export function ThemeToggle({ className }: { className?: string }) {
  const t = useT();
  const pref = useSyncExternalStore(subscribe, read, () => "system" as ThemePref);
  const opts: { v: ThemePref; icon: typeof Sun; label: string }[] = [
    { v: "light", icon: Sun, label: msg("Light") },
    { v: "dark", icon: Moon, label: msg("Dark") },
    { v: "system", icon: Monitor, label: msg("System") },
  ];
  return (
    <div className={cn("inline-flex rounded-sm border border-border bg-surface-2 p-0.5", className)} role="radiogroup" aria-label={t("Theme")}>
      {opts.map((o) => (
        <button
          key={o.v}
          role="radio"
          aria-checked={pref === o.v}
          title={t(o.label)}
          onClick={() => setTheme(o.v)}
          className={cn("flex h-7 w-7 items-center justify-center rounded-sm text-subtle transition-colors hover:text-fg", pref === o.v && "bg-surface text-fg shadow-card")}
        >
          <o.icon className="h-3.5 w-3.5" />
          <span className="sr-only">{t(o.label)}</span>
        </button>
      ))}
    </div>
  );
}
