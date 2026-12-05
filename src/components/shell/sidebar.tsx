"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { cn } from "@/lib/text";
import { LogoMark } from "@/components/brand/logo";
import { useT } from "@/i18n/client";
import { Dialog } from "@/components/ui/dialog";
import { bottomTabs, visibleNav } from "./nav";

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
              <span className="label-tech block text-[9.5px]">{t("Shop")}</span>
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
                        "group relative flex h-9 items-center gap-2.5 rounded-sm text-[14px] transition-colors",
                        collapsed ? "justify-center" : "px-3",
                        active ? "bg-surface-2 font-medium text-fg" : "text-muted hover:bg-surface-2/70 hover:text-fg",
                      )}
                    >
                      {active ? <span aria-hidden className="absolute inset-y-1.5 start-0 w-[2px] bg-signal" /> : null}
                      <item.icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-fg" : "text-subtle group-hover:text-fg")} strokeWidth={1.75} />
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
      <button onClick={toggle} className="flex h-11 items-center justify-center gap-2 border-t border-border font-mono text-[10.5px] uppercase tracking-[0.08em] text-subtle hover:text-fg" aria-label={collapsed ? t("Show full menu") : t("Make menu smaller")}>
        {collapsed ? <PanelLeftOpen className="h-4 w-4 rtl:-scale-x-100" /> : <><PanelLeftClose className="h-4 w-4 rtl:-scale-x-100" /> {t("Smaller menu")}</>}
      </button>
    </aside>
  );
}

/** The full menu as a sheet, for phones and tablets. */
function MenuSheet({ permissions, onClose }: { permissions: string[]; onClose: () => void }) {
  const t = useT();
  const pathname = usePathname();
  const sections = visibleNav(permissions);
  return (
    <Dialog label={t("Menu")} onClose={onClose} className="lg:hidden">
      <nav className="absolute inset-y-0 start-0 flex w-[min(20rem,86vw)] flex-col bg-surface shadow-pop">
        <div className="flex h-14 items-center justify-between border-b border-border px-4">
          <span className="text-base font-semibold">{t("Menu")}</span>
          <button onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-sm hover:bg-surface-2" aria-label={t("Close menu")}><X className="h-5 w-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          {sections.map((s, i) => (
            <div key={i} className="mb-4">
              {s.label ? <p className="px-3 pb-1 text-[13px] font-medium text-subtle">{t(s.label)}</p> : null}
              {s.items.map((item) => (
                <Link key={item.href} href={item.href} onClick={onClose} aria-current={isActive(pathname, item.href) ? "page" : undefined} className={cn("relative flex h-12 items-center gap-3 rounded-sm px-3 text-[16px]", isActive(pathname, item.href) ? "bg-surface-2 font-semibold text-fg before:absolute before:inset-y-2 before:start-0 before:w-[3px] before:bg-signal" : "text-fg hover:bg-surface-2")}>
                  <item.icon className="h-5 w-5 shrink-0 text-muted" /> {t(item.label)}
                </Link>
              ))}
            </div>
          ))}
        </div>
      </nav>
    </Dialog>
  );
}

/**
 * Phone and tablet navigation: a bottom bar with the everyday screens (big,
 * labelled, in thumb reach) and "More" for the rest.
 */
export function BottomNav({ permissions }: { permissions: string[] }) {
  const t = useT();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const tabs = bottomTabs(permissions);
  const SHORT: Record<string, string> = { "/customers": t("Customers"), "/products": t("Items") };
  return (
    <>
      <nav className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/96 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm lg:hidden" aria-label={t("Main")}>
        <ul className="mx-auto flex max-w-xl">
          {tabs.map((item) => {
            const active = isActive(pathname, item.href);
            const sell = item.href === "/pos";
            return (
              <li key={item.href} className="flex-1">
                <Link href={item.href} aria-current={active ? "page" : undefined} className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[12px] font-medium", active ? "text-fg" : "text-muted")}>
                  <span className={cn("flex h-8 w-12 items-center justify-center rounded-full", sell ? "bg-accent text-accent-fg" : active ? "bg-surface-2" : "")}>
                    <item.icon className="h-5 w-5" strokeWidth={active || sell ? 2.2 : 1.8} />
                  </span>
                  <span className="max-w-full truncate px-1">{SHORT[item.href] ?? t(item.label)}</span>
                </Link>
              </li>
            );
          })}
          <li className="flex-1">
            <button onClick={(e) => { e.currentTarget.focus({ preventScroll: true }); setOpen(true); }} className="flex h-16 w-full flex-col items-center justify-center gap-1 text-[12px] font-medium text-muted" aria-haspopup="dialog" aria-expanded={open}>
              <span className="flex h-8 w-12 items-center justify-center rounded-full"><Menu className="h-5 w-5" /></span>
              {t("More")}
            </button>
          </li>
        </ul>
      </nav>
      {open ? <MenuSheet permissions={permissions} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
