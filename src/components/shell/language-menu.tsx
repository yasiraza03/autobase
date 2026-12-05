"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Globe } from "lucide-react";
import { cn } from "@/lib/text";
import { LOCALE_META, LOCALES, type Locale } from "@/i18n/config";
import { useT } from "@/i18n/client";
import { useSwitchLocale } from "./locale-switch";

/** What each language is called in the other one, shown under its own name. */
const OTHER_NAME: Record<Locale, string> = { en: "انگریزی", ur: "Urdu" };

/**
 * Globe button that opens a small language menu (English / اردو).
 * `placement="up"` opens above the button, for footers.
 */
export function LanguageMenu({
  placement = "down",
  compact = false,
  className,
}: {
  placement?: "down" | "up";
  /** Icon only on the button (the current language is still announced). */
  compact?: boolean;
  className?: string;
}) {
  const t = useT();
  const { current, pending, choose } = useSwitchLocale();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    items.current[Math.max(0, LOCALES.indexOf(current))]?.focus();
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open, current]);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };

  const onMenuKey = (e: React.KeyboardEvent) => {
    const list = items.current.filter(Boolean) as HTMLButtonElement[];
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    const go = (n: number) => list[(n + list.length) % list.length]?.focus();
    if (e.key === "ArrowDown") { e.preventDefault(); go(i + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); go(i - 1); }
    else if (e.key === "Home") { e.preventDefault(); go(0); }
    else if (e.key === "End") { e.preventDefault(); go(list.length - 1); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "Tab") close(false);
  };

  return (
    <div ref={root} className={cn("relative", className)}>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={t("Language: {name}. Change language", { name: LOCALE_META[current].label })}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOpen(true); }
        }}
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-sm border border-border bg-surface-2 px-2 text-[13px] font-medium text-muted transition-colors hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          open && "text-fg",
          pending && "opacity-60",
        )}
      >
        <Globe aria-hidden className="h-4 w-4" />
        {!compact && (
          <span lang={current} className={cn(current === "ur" && "font-[family-name:var(--font-naskh)]")}>
            {current === "en" ? "EN" : LOCALE_META.ur.label}
          </span>
        )}
        <ChevronDown aria-hidden className={cn("h-3.5 w-3.5 transition-transform", open !== (placement === "up") && "rotate-180")} />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={t("Choose a language")}
          onKeyDown={onMenuKey}
          className={cn(
            "absolute end-0 z-50 w-48 rounded-md border border-border bg-surface p-1 shadow-pop motion-safe:animate-[ab-reveal_160ms_var(--ease-precise)_both]",
            placement === "down" ? "top-full mt-2" : "bottom-full mb-2",
          )}
        >
          {LOCALES.map((l, i) => {
            const active = l === current;
            return (
              <button
                key={l}
                ref={(el) => { items.current[i] = el; }}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                lang={l}
                dir={LOCALE_META[l].dir}
                onClick={() => {
                  close();
                  choose(l);
                }}
                className={cn(
                  "flex w-full items-center gap-3 rounded-sm px-3 py-2 text-start outline-none transition-colors hover:bg-surface-2 focus-visible:bg-surface-2",
                  active && "text-fg",
                )}
              >
                <span className="flex-1">
                  <span className={cn("block text-[14px] font-medium", l === "ur" && "font-[family-name:var(--font-naskh)] text-[15px]")}>
                    {LOCALE_META[l].label}
                  </span>
                  <span
                    lang={l === "en" ? "ur" : "en"}
                    className={cn("block text-[12px] text-subtle", l === "en" && "font-[family-name:var(--font-naskh)]")}
                  >
                    {OTHER_NAME[l]}
                  </span>
                </span>
                {active && <Check aria-hidden className="h-4 w-4 text-accent" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
