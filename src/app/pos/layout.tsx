import Link from "next/link";
import { ArrowLeft, CloudUpload } from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { OfflineIndicator } from "@/components/shell/offline-indicator";
import { HelpButton } from "@/components/shell/help-button";
import { LanguageMenu } from "@/components/shell/language-menu";
import { requireTenant } from "@/server/context";
import { permissionsFor } from "@/server/permissions";
import { getT } from "@/i18n/server";

/** Full-screen counter layout: no sidebar, maximum room for the cart. */
export default async function PosLayout({ children }: LayoutProps<"/pos">) {
  const ctx = await requireTenant("sales.create");
  const t = await getT();
  return (
    <div className="min-h-screen bg-bg">
      <header className="no-print flex h-14 items-center gap-2 border-b border-border bg-surface px-2 sm:gap-3 sm:px-4">
        <Link href="/dashboard" className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-2 text-sm text-muted hover:bg-surface-2 hover:text-fg"><ArrowLeft className="h-4 w-4 rtl:-scale-x-100" /> {t("Back")}</Link>
        <LogoMark className="hidden h-6 w-6 shrink-0 sm:block" />
        <span className="hidden min-w-0 truncate text-sm font-semibold sm:block">{ctx.settings.name}</span>
        <span className="shrink-0 text-sm font-medium">{t("Sell")}</span>
        <div className="ms-auto flex items-center gap-2">
          <OfflineIndicator />
          <Link href="/pos/sync" aria-label={t("Sales not sent yet")} className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg px-2 text-sm text-muted hover:bg-surface-2"><CloudUpload className="h-5 w-5" /><span className="hidden md:inline">{t("Sales not sent yet")}</span></Link>
          <LanguageMenu compact />
          <span className="hidden md:block"><ThemeToggle /></span>
          <HelpButton inline permissions={[...permissionsFor(ctx.role)]} whatsapp={process.env.SUPPORT_WHATSAPP} phone={process.env.SUPPORT_PHONE} />
        </div>
      </header>
      {ctx.settings.isDemo ? <div className="bg-ink px-4 py-1 text-center text-xs text-ink-fg">{t("Practice shop. Sales here are not real.")}</div> : null}
      {children}
    </div>
  );
}
