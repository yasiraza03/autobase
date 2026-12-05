import "server-only";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Executor } from "@/db/client";
import { notifications, tenantUsers } from "@/db/schema";
import type { Vars } from "@/i18n/translate";
import { ROLES, roleHas, type Permission } from "@/server/permissions";
import type { ServiceContext } from "@/server/authz";

/**
 * Notify every active member whose role has `permission`. Runs inside the caller's tenant transaction.
 * `title` and `body` are English templates (mark them with msg); `params` fills their `{placeholders}`.
 * All three are stored, and the notification is translated for whoever reads it.
 */
export async function notifyMembers(
  tx: Executor,
  tenantId: string,
  permission: Permission,
  n: { kind: string; title: string; body?: string; params?: Vars; link?: string; severity?: "info" | "warning" | "critical" },
) {
  const roles = ROLES.filter((r) => roleHas(r, permission));
  const members = await tx
    .select({ userId: tenantUsers.userId })
    .from(tenantUsers)
    .where(and(eq(tenantUsers.tenantId, tenantId), eq(tenantUsers.status, "active"), inArray(tenantUsers.role, roles)));
  if (members.length === 0) return;
  await tx.insert(notifications).values(
    members.map((m) => ({
      tenantId,
      userId: m.userId,
      kind: n.kind,
      title: n.title,
      body: n.body,
      params: n.params ? (Object.fromEntries(Object.entries(n.params).filter(([, v]) => v !== null && v !== undefined)) as Record<string, string | number>) : undefined,
      link: n.link,
      severity: n.severity ?? "info",
    })),
  );
}

export async function listNotifications(tx: Executor, ctx: ServiceContext, opts: { unreadOnly?: boolean; limit?: number } = {}) {
  return tx
    .select()
    .from(notifications)
    .where(and(eq(notifications.tenantId, ctx.tenantId), eq(notifications.userId, ctx.userId), opts.unreadOnly ? isNull(notifications.readAt) : undefined))
    .orderBy(desc(notifications.createdAt))
    .limit(opts.limit ?? 100);
}

export async function unreadCount(tx: Executor, ctx: ServiceContext): Promise<number> {
  const [r] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.tenantId, ctx.tenantId), eq(notifications.userId, ctx.userId), isNull(notifications.readAt)));
  return r?.n ?? 0;
}

export async function markRead(tx: Executor, ctx: ServiceContext, id?: string) {
  await tx
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.tenantId, ctx.tenantId),
        eq(notifications.userId, ctx.userId),
        isNull(notifications.readAt),
        id ? eq(notifications.id, id) : undefined,
      ),
    );
}
