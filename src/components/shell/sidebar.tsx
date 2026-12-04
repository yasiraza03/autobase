"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/text";
import { LogoMark } from "@/components/brand/logo";
import { visibleNav } from "./nav";

function isActive(pathname: string, href: string) {
  if (href === "/parts") return pathname === "/parts" || (pathname.startsWith("/parts/") && !pathname.startsWith("/parts/vehicles") && !pathname.startsWith("/parts/fitment"));
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Sidebar({ permissions, initialCollapsed, tenantName }: { permissions: string[]; initialCollapsed: boolean; tenantName: string }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const sections = visibleNav(permissions);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `ab_sidebar=${next ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
  };
  return (
    <aside className={cn("no-print sticky top-0 hidden h-screen shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-200 lg:flex", collapsed ? "w-[64px]" : "w-[236px]")}>
      <div className={cn("flex h-14 items-center gap-2 border-b border-border", collapsed ? "justify-center px-2" : "px-4")}>
        <Link href="/dashboard" className="flex min-w-0 items-center gap-2" title={tenantName}>
          <LogoMark className="h-7 w-7 shrink-0" />
          {!collapsed ? <span className="truncate text-sm font-semibold tracking-tight">{tenantName}</span> : null}
        </Link>
      </div>
      <nav className="flex-1 overflow-y-auto px-2 py-3 scrollbar-thin" aria-label="Main">
        {sections.map((s, i) => (
          <div key={i} className="mb-3">
            {s.label && !collapsed ? <p className="px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-subtle">{s.label}</p> : null}
            <ul className="space-y-0.5">
              {s.items.map((item) => {
                const active = isActive(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      title={collapsed ? item.label : undefined}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group flex h-8 items-center gap-2.5 rounded-lg text-[13.5px] transition-colors",
                        collapsed ? "justify-center" : "px-2.5",
                        active ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-surface-2 hover:text-fg",
                      )}
                    >
                      <item.icon className="h-[17px] w-[17px] shrink-0" />
                      {!collapsed ? <span className="truncate">{item.label}</span> : null}
                      {!collapsed && item.shortcut ? <kbd className="ml-auto rounded border border-border px-1 text-[10px] text-subtle">{item.shortcut}</kbd> : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <button onClick={toggle} className="flex h-11 items-center justify-center gap-2 border-t border-border text-xs text-subtle hover:text-fg" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
        {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <><PanelLeftClose className="h-4 w-4" /> Collapse</>}
      </button>
    </aside>
  );
}

export function MobileNav({ permissions }: { permissions: string[] }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const sections = visibleNav(permissions);
  return (
    <div className="lg:hidden">
      <button onClick={() => setOpen(true)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-border" aria-label="Open menu">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
      </button>
      {open ? (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <nav className="absolute inset-y-0 left-0 w-72 overflow-y-auto bg-surface p-3 shadow-pop">
            {sections.map((s, i) => (
              <div key={i} className="mb-3">
                {s.label ? <p className="px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-subtle">{s.label}</p> : null}
                {s.items.map((item) => (
                  <Link key={item.href} href={item.href} onClick={() => setOpen(false)} className={cn("flex h-10 items-center gap-3 rounded-lg px-3 text-sm", isActive(pathname, item.href) ? "bg-accent-soft font-medium text-accent" : "text-fg hover:bg-surface-2")}>
                    <item.icon className="h-4 w-4" /> {item.label}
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
