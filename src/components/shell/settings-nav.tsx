"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/text";
import { useT } from "@/i18n/client";

export function SettingsNav({ items }: { items: { href: string; label: string; group: string }[] }) {
  const pathname = usePathname();
  const t = useT();
  const groups = [...new Set(items.map((i) => i.group))];
  return (
    <nav aria-label={t("Settings")} className="space-y-4">
      {groups.map((g) => (
        <div key={g}>
          <div className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wide text-subtle">{g}</div>
          <ul>
            {items.filter((i) => i.group === g).map((i) => {
              const active = pathname === i.href;
              return (
                <li key={i.href}>
                  <Link href={i.href} aria-current={active ? "page" : undefined} className={cn("block rounded-md px-2 py-1.5 text-sm text-muted hover:bg-surface-2 hover:text-fg", active && "bg-accent-soft font-medium text-accent hover:bg-accent-soft hover:text-accent")}>{i.label}</Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
