import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { OfflineIndicator } from "@/components/shell/offline-indicator";
import { requireTenant } from "@/server/context";
import { getT } from "@/i18n/server";

/** Full-screen counter layout: no sidebar, maximum room for the cart. */
export default async function PosLayout({ children }: LayoutProps<"/pos">) {
  const ctx = await requireTenant("sales.create");
  const t = await getT();
  return (
    <div className="min-h-screen bg-bg">
      <header className="no-print flex h-14 items-center gap-3 border-b border-border bg-surface px-4">
        <Link href="/dashboard" className="flex items-center gap-2 rounded-lg px-2 py-1 text-sm text-muted hover:bg-surface-2 hover:text-fg"><ArrowLeft className="h-4 w-4 rtl:-scale-x-100" /> {t("Back")}</Link>
        <LogoMark className="h-6 w-6" />
        <span className="text-sm font-semibold">{ctx.settings.name}</span>
        <span className="text-xs text-subtle">{t("Point of sale")}</span>
        <div className="ms-auto flex items-center gap-2">
          <OfflineIndicator />
          <Link href="/pos/sync" className="rounded-lg px-2 py-1 text-xs text-muted hover:bg-surface-2">{t("Sync queue")}</Link>
          <ThemeToggle />
        </div>
      </header>
      {ctx.settings.isDemo ? <div className="bg-ink px-4 py-1 text-center text-xs text-ink-fg">{t("Demo business — sales here are sample data.")}</div> : null}
      {children}
    </div>
  );
}
