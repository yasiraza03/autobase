import Link from "next/link";
import { cookies } from "next/headers";
import { Bell, ChevronDown, FlaskConical, LogOut, Shield, UserRound } from "lucide-react";
import { withTenant } from "@/db/tenant";
import { Sidebar, BottomNav } from "@/components/shell/sidebar";
import { HelpButton } from "@/components/shell/help-button";
import { CommandPalette, SearchTrigger } from "@/components/shell/command-palette";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { OfflineIndicator } from "@/components/shell/offline-indicator";
import { LanguageMenu } from "@/components/shell/language-menu";
import { getT } from "@/i18n/server";
import { initials } from "@/lib/text";
import { LogoMark } from "@/components/brand/logo";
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
  const t = await getT();

  return (
    <div className="flex min-h-screen">
      <Sidebar permissions={permissions} initialCollapsed={collapsed} tenantName={ctx.settings.name} />
      <div className="flex min-w-0 flex-1 flex-col">
        {ctx.settings.isDemo ? (
          <div className="no-print flex items-center justify-center gap-2 bg-ink px-4 py-1.5 text-center font-mono text-[11px] tracking-[0.02em] text-ink-fg">
            <FlaskConical className="h-3.5 w-3.5" /> {t("Demo business — sample data for exploring Autobase. Fitment links here are unverified demo data, not real compatibility.")}
          </div>
        ) : null}
        <header className="no-print sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-border bg-bg/92 px-4 backdrop-blur-sm lg:px-6">
          <Link href="/dashboard" className="shrink-0 lg:hidden" aria-label={t("Home")}><LogoMark className="h-8 w-8" /></Link>
          <div className="min-w-0 flex-1"><SearchTrigger /></div>
          <OfflineIndicator />
          <span className="hidden sm:block"><ThemeToggle /></span>
          <LanguageMenu compact />
          <Link href="/notifications" className="relative flex h-9 w-9 items-center justify-center rounded-sm text-muted hover:bg-surface-2 hover:text-fg" aria-label={unread ? t("Notifications, {n} unread", { n: unread }) : t("Notifications")}>
            <Bell className="h-[18px] w-[18px]" />
            {unread > 0 ? <span className="absolute end-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-sm bg-accent px-1 font-mono text-[10px] font-medium text-accent-fg">{unread > 99 ? "99+" : unread}</span> : null}
          </Link>
          <details className="group relative">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-sm py-1 ps-1 pe-2 hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
              <span className="flex h-7 w-7 items-center justify-center rounded-sm bg-ink font-mono text-[11px] font-medium text-ink-fg">{initials(ctx.user.fullName)}</span>
              <span className="hidden text-start leading-tight md:block">
                <span className="block text-[13px] font-medium">{ctx.user.fullName}</span>
                <span className="label-tech block text-[9.5px]">{t(ROLE_LABELS[ctx.role])}</span>
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-subtle" />
            </summary>
            <div className="absolute end-0 mt-2 w-64 rounded-xl border border-border bg-surface p-1 shadow-pop">
              <div className="border-b border-border px-3 py-2">
                <p className="truncate text-sm font-medium">{ctx.user.fullName}</p>
                <p className="truncate text-xs text-subtle">{ctx.user.email}</p>
              </div>
              {ctx.memberships.length > 1 ? (
                <div className="border-b border-border py-1">
                  <p className="label-tech px-3 py-1.5">{t("Switch business")}</p>
                  {ctx.memberships.map((m) => (
                    <form key={m.tenantId} action={switchTenantAction}>
                      <input type="hidden" name="tenantId" value={m.tenantId} />
                      <button type="submit" disabled={m.tenantId === ctx.tenantId} className="flex w-full items-center justify-between rounded-sm px-3 py-1.5 text-start text-sm hover:bg-surface-2 disabled:font-medium disabled:text-accent">
                        <span className="truncate">{m.name}</span><span className="text-[11px] text-subtle">{t(ROLE_LABELS[m.role])}</span>
                      </button>
                    </form>
                  ))}
                </div>
              ) : null}
              <div className="py-1">
                <Link href="/settings/profile" className="flex items-center gap-2 rounded-sm px-3 py-1.5 text-sm hover:bg-surface-2"><UserRound className="h-4 w-4 text-subtle" /> {t("Profile")}</Link>
                <Link href="/settings/security" className="flex items-center gap-2 rounded-sm px-3 py-1.5 text-sm hover:bg-surface-2"><Shield className="h-4 w-4 text-subtle" /> {t("Sessions & security")}</Link>
                <div className="px-3 py-1.5 sm:hidden"><ThemeToggle /></div>
                <form action={logoutAction}>
                  <button type="submit" className="flex w-full items-center gap-2 rounded-sm px-3 py-1.5 text-sm text-danger hover:bg-danger-soft"><LogOut className="h-4 w-4 rtl:-scale-x-100" /> {t("Sign out")}</button>
                </form>
              </div>
            </div>
          </details>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 pb-40 pt-5 lg:px-8 lg:pb-24 lg:pt-6">{children}</main>
      </div>
      <CommandPalette permissions={permissions} />
      <BottomNav permissions={permissions} />
      <HelpButton permissions={permissions} whatsapp={process.env.SUPPORT_WHATSAPP} phone={process.env.SUPPORT_PHONE} />
    </div>
  );
}
