"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/text";
import { LogoMark } from "@/components/brand/logo";
import { useT } from "@/i18n/client";
import { visibleNav } from "./nav";

function isActive(pathname: string, href: string) {
  if (href === "/parts") return pathname === "/parts" || (pathname.startsWith("/parts/") && !pathname.startsWith("/parts/vehicles") && !pathname.startsWith("/parts/fitment"));
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Sidebar({ permissions, initialCollapsed, tenantName }: { permissions: string[]; initialCollapsed: boolean; tenantName: string }) {
  const t = useT();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const sections = visibleNav(permissions);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `ab_sidebar=${next ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
  };
  return (
    <aside className={cn("no-print sticky top-0 hidden h-screen shrink-0 flex-col border-e border-border bg-surface transition-[width] duration-200 lg:flex", collapsed ? "w-[64px]" : "w-[236px]")}>
      <div className={cn("flex h-14 items-center gap-2.5 border-b border-border", collapsed ? "justify-center px-2" : "px-4")}>
        <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5" title={tenantName}>
          <LogoMark className="h-7 w-7 shrink-0" />
          {!collapsed ? (
            <span className="min-w-0 leading-tight">
              <span className="label-tech block text-[9.5px]">{t("Workspace")}</span>
              <span className="block truncate text-[13.5px] font-semibold tracking-[-0.01em]">{tenantName}</span>
            </span>
          ) : null}
        </Link>
      </div>
      <nav className="flex-1 overflow-y-auto px-2 py-3 scrollbar-thin" aria-label={t("Main")}>
        {sections.map((s, i) => (
          <div key={i} className="mb-3">
            {s.label && !collapsed ? <p className="label-tech px-3 pb-1.5 pt-1">{t(s.label)}</p> : collapsed && i > 0 ? <div className="mx-3 mb-2 border-t border-border" /> : null}
            <ul className="space-y-0.5">
              {s.items.map((item) => {
                const active = isActive(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      title={collapsed ? t(item.label) : undefined}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group relative flex h-8 items-center gap-2.5 rounded-sm text-[13.5px] transition-colors",
                        collapsed ? "justify-center" : "px-3",
                        active ? "bg-surface-2 font-medium text-fg" : "text-muted hover:bg-surface-2/70 hover:text-fg",
                      )}
                    >
                      {active ? <span aria-hidden className="absolute inset-y-1.5 start-0 w-[2px] bg-signal" /> : null}
                      <item.icon className={cn("h-[16px] w-[16px] shrink-0", active ? "text-fg" : "text-subtle group-hover:text-fg")} strokeWidth={1.75} />
                      {!collapsed ? <span className="truncate">{t(item.label)}</span> : null}
                      {!collapsed && item.shortcut ? <kbd className="ms-auto rounded-sm border border-border px-1 font-mono text-[10px] text-subtle">{item.shortcut}</kbd> : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <button onClick={toggle} className="flex h-11 items-center justify-center gap-2 border-t border-border font-mono text-[10.5px] uppercase tracking-[0.08em] text-subtle hover:text-fg" aria-label={collapsed ? t("Expand sidebar") : t("Collapse sidebar")}>
        {collapsed ? <PanelLeftOpen className="h-4 w-4 rtl:-scale-x-100" /> : <><PanelLeftClose className="h-4 w-4 rtl:-scale-x-100" /> {t("Collapse")}</>}
      </button>
    </aside>
  );
}

export function MobileNav({ permissions }: { permissions: string[] }) {
  const t = useT();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const sections = visibleNav(permissions);
  return (
    <div className="lg:hidden">
      <button onClick={() => setOpen(true)} className="flex h-9 w-9 items-center justify-center rounded-sm border border-border" aria-label={t("Open menu")}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
      </button>
      {open ? (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={t("Menu")}>
          <div className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} />
          <nav className="absolute inset-y-0 start-0 w-72 overflow-y-auto bg-surface p-3 shadow-pop">
            {sections.map((s, i) => (
              <div key={i} className="mb-3">
                {s.label ? <p className="label-tech px-3 pb-1.5">{t(s.label)}</p> : null}
                {s.items.map((item) => (
                  <Link key={item.href} href={item.href} onClick={() => setOpen(false)} className={cn("relative flex h-10 items-center gap-3 rounded-sm px-3 text-sm", isActive(pathname, item.href) ? "bg-surface-2 font-medium text-fg before:absolute before:inset-y-2 before:start-0 before:w-[2px] before:bg-signal" : "text-muted hover:bg-surface-2 hover:text-fg")}>
                    <item.icon className="h-4 w-4" /> {t(item.label)}
                  </Link>
                ))}
              </div>
            ))}
          </nav>
        </div>
      ) : null}
    </div>
  );
}
