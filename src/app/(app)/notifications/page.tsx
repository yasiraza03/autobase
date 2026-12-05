import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Bell, CheckCheck, Info, XCircle } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { cn } from "@/lib/text";
import { formatDateTime } from "@/lib/dates";
import { getT } from "@/i18n/server";
import { msg } from "@/i18n/msg";
import { requireTenant } from "@/server/context";
import { listNotifications } from "@/server/modules/notifications/service";
import { markAllReadAction, openNotificationAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Notifications") };
}

const ICON = { info: Info, warning: AlertTriangle, danger: XCircle, critical: XCircle } as const;
const TONE: Record<string, string> = { info: "text-info", warning: "text-warning", danger: "text-danger", critical: "text-danger" };

export default async function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  const ctx = await requireTenant();
  const t = await getT();
  const sp = await searchParams;
  const unreadOnly = sp.filter === "unread";
  const rows = await pageData(ctx, (tx) => listNotifications(tx, ctx, { unreadOnly }));
  const anyUnread = rows.some((r) => !r.readAt);
  return (
    <div className="max-w-3xl">
      <PageHeader
        title={t("Notifications")}
        description={t("Disputed fitments, stock problems from offline sales, invitations and other things that need your attention.")}
        actions={anyUnread ? <form action={markAllReadAction}><Button type="submit" size="sm"><CheckCheck className="h-4 w-4" /> {t("Mark all read")}</Button></form> : null}
      />
      <div className="mb-3 flex gap-1">
        {[["", msg("All")], ["unread", msg("Unread")]].map(([v, l]) => <Link key={v} href={v ? `/notifications?filter=${v}` : "/notifications"} className={(sp.filter ?? "") === v ? "rounded-md bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent" : "rounded-md px-2.5 py-1 text-xs font-medium text-muted hover:text-fg"}>{t(l)}</Link>)}
      </div>
      <Card>
        {rows.length === 0 ? <EmptyState icon={Bell} title={unreadOnly ? t("You're all caught up") : t("No notifications yet")} /> : (
          <ul className="divide-y divide-border">
            {rows.map((n) => {
              const Icon = ICON[n.severity as keyof typeof ICON] ?? Info;
              const body = (
                <div className="flex gap-3 px-5 py-3.5 text-start">
                  <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", TONE[n.severity] ?? "text-info")} />
                  <div className="min-w-0 flex-1">
                    <div className={cn("text-sm", n.readAt ? "text-muted" : "font-semibold")}>{t(n.title, n.params ?? undefined)}</div>
                    {n.body ? <p className="mt-0.5 text-sm text-muted">{t(n.body, n.params ?? undefined)}</p> : null}
                    <div className="mt-1 text-xs text-subtle">{formatDateTime(n.createdAt, ctx.settings.timezone)}</div>
                  </div>
                  {!n.readAt ? <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent" aria-label={t("Unread")} /> : null}
                </div>
              );
              return (
                <li key={n.id} className={n.readAt ? undefined : "bg-accent-soft/40"}>
                  {n.link ? (
                    <form action={openNotificationAction}>
                      <input type="hidden" name="id" value={n.id} />
                      <input type="hidden" name="link" value={n.link} />
                      <button type="submit" className="block w-full hover:bg-surface-2">{body}</button>
                    </form>
                  ) : body}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
