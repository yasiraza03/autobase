import "server-only";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Executor } from "@/db/client";
import { auditLogs, userSessions, users } from "@/db/schema";
import { NotFoundError, ValidationError, zodFieldErrors } from "@/lib/errors";
import { msg } from "@/i18n/msg";
import { audit } from "@/server/audit";
import { assertCan, type ServiceContext } from "@/server/authz";

const profileSchema = z.object({ fullName: z.string().trim().min(2, msg("Enter your name.")).max(120) });

export async function updateProfile(userId: string, input: unknown) {
  const r = profileSchema.safeParse(input);
  if (!r.success) throw new ValidationError(undefined, zodFieldErrors(r.error.issues));
  const db = await getDb();
  await db.update(users).set({ fullName: r.data.fullName }).where(eq(users.id, userId));
  await audit(db, { tenantId: null, actorUserId: userId, action: "account.profile_updated" });
}

/** Sign out one of the user's own sessions (never another user's). */
export async function revokeOwnSession(userId: string, sessionId: string) {
  const db = await getDb();
  const rows = await db.delete(userSessions).where(and(eq(userSessions.id, sessionId), eq(userSessions.userId, userId))).returning({ id: userSessions.id });
  if (!rows.length) throw new NotFoundError(msg("Session not found."));
  await audit(db, { tenantId: null, actorUserId: userId, action: "auth.session_revoked", entityType: "user_session", entityId: sessionId });
}

/** The business's audit trail. Read-only; entries can't be edited or deleted. */
export async function listAuditLog(tx: Executor, ctx: ServiceContext, opts: { q?: string; page?: number; pageSize?: number }) {
  assertCan(ctx, "audit.view");
  const pageSize = opts.pageSize ?? 50;
  const page = Math.max(1, opts.page ?? 1);
  const q = opts.q?.trim();
  const rows = await tx
    .select({ id: auditLogs.id, action: auditLogs.action, entityType: auditLogs.entityType, entityId: auditLogs.entityId, summary: auditLogs.summary, ip: auditLogs.ip, createdAt: auditLogs.createdAt, actorName: users.fullName, actorEmail: users.email })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorUserId))
    .where(and(eq(auditLogs.tenantId, ctx.tenantId), q ? or(ilike(auditLogs.action, `%${q}%`), ilike(auditLogs.summary, `%${q}%`), ilike(users.fullName, `%${q}%`)) : undefined))
    .orderBy(desc(auditLogs.createdAt), desc(sql`${auditLogs.id}`))
    .limit(pageSize + 1)
    .offset((page - 1) * pageSize);
  return { rows: rows.slice(0, pageSize), hasMore: rows.length > pageSize, page };
}
