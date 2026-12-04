import Link from "next/link";
import { cookies } from "next/headers";
import { Bell, ChevronDown, FlaskConical, LogOut, Shield, UserRound } from "lucide-react";
import { withTenant } from "@/db/tenant";
import { Sidebar, MobileNav } from "@/components/shell/sidebar";
import { CommandPalette, SearchTrigger } from "@/components/shell/command-palette";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { OfflineIndicator } from "@/components/shell/offline-indicator";
import { initials } from "@/lib/text";
import { requireTenant } from "@/server/context";
import { permissionsFor, ROLE_LABELS } from "@/server/permissions";
import { unreadCount } from "@/server/modules/notifications/service";
import { logoutAction } from "../(auth)/actions";
import { switchTenantAction } from "./shell-actions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const ctx = await requireTenant();
  const permissions = [...permissionsFor(ctx.role)];
  const unread = await withTenant(ctx, (tx) => unreadCount(tx, ctx));
  const collapsed = (await cookies()).get("ab_sidebar")?.value === "1";

  return (
    <div className="flex min-h-screen">
      <Sidebar permissions={permissions} initialCollapsed={collapsed} tenantName={ctx.settings.name} />
      <div className="flex min-w-0 flex-1 flex-col">
        {ctx.settings.isDemo ? (
          <div className="no-print flex items-center justify-center gap-2 bg-ink px-4 py-1.5 text-center text-xs text-ink-fg">
            <FlaskConical className="h-3.5 w-3.5" /> Demo business — sample data for exploring Autobase. Fitment links here are unverified demo data, not real compatibility.
          </div>
        ) : null}
        <header className="no-print sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-border bg-surface/85 px-4 backdrop-blur lg:px-6">
          <MobileNav permissions={permissions} />
          <div className="flex-1"><SearchTrigger /></div>
          <OfflineIndicator />
          <ThemeToggle className="hidden sm:inline-flex" />
          <Link href="/notifications" className="relative flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}>
            <Bell className="h-[18px] w-[18px]" />
            {unread > 0 ? <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-accent-fg">{unread > 99 ? "99+" : unread}</span> : null}
          </Link>
          <details className="group relative">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg py-1 pl-1 pr-2 hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink text-[11px] font-semibold text-ink-fg">{initials(ctx.user.fullName)}</span>
              <span className="hidden text-left leading-tight md:block">
                <span className="block text-[13px] font-medium">{ctx.user.fullName}</span>
                <span className="block text-[11px] text-subtle">{ROLE_LABELS[ctx.role]}</span>
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-subtle" />
            </summary>
            <div className="absolute right-0 mt-2 w-64 rounded-xl border border-border bg-surface p-1.5 shadow-pop">
              <div className="border-b border-border px-3 py-2">
                <p className="truncate text-sm font-medium">{ctx.user.fullName}</p>
                <p className="truncate text-xs text-subtle">{ctx.user.email}</p>
              </div>
              {ctx.memberships.length > 1 ? (
                <div className="border-b border-border py-1">
                  <p className="px-3 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-subtle">Switch business</p>
                  {ctx.memberships.map((m) => (
                    <form key={m.tenantId} action={switchTenantAction}>
                      <input type="hidden" name="tenantId" value={m.tenantId} />
                      <button type="submit" disabled={m.tenantId === ctx.tenantId} className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-sm hover:bg-surface-2 disabled:font-medium disabled:text-accent">
                        <span className="truncate">{m.name}</span><span className="text-[11px] text-subtle">{ROLE_LABELS[m.role]}</span>
                      </button>
                    </form>
                  ))}
                </div>
              ) : null}
              <div className="py-1">
                <Link href="/settings/profile" className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm hover:bg-surface-2"><UserRound className="h-4 w-4 text-subtle" /> Profile</Link>
                <Link href="/settings/security" className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm hover:bg-surface-2"><Shield className="h-4 w-4 text-subtle" /> Sessions & security</Link>
                <div className="px-3 py-1.5 sm:hidden"><ThemeToggle /></div>
                <form action={logoutAction}>
                  <button type="submit" className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-sm text-danger hover:bg-danger-soft"><LogOut className="h-4 w-4" /> Sign out</button>
                </form>
              </div>
            </div>
          </details>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 lg:px-8">{children}</main>
      </div>
      <CommandPalette permissions={permissions} />
    </div>
  );
}
