import "server-only";
import { and, eq, gt, lt, ne } from "drizzle-orm";
import { getDb } from "@/db/client";
import { userSessions, users } from "@/db/schema";
import { generateToken, sha256Hex } from "./crypto";

/**
 * Opaque, server-side sessions. The cookie holds a random 256-bit token; the
 * database stores only its SHA-256, so a database leak does not leak sessions.
 */
export const SESSION_COOKIE = "ab_session";
export const PERSIST_COOKIE = "ab_persist";
const DAY = 86_400_000;
export const PERSISTENT_TTL_MS = 30 * DAY;
export const SHORT_TTL_MS = 12 * 3_600_000;

export type SessionUser = {
  id: string;
  email: string;
  fullName: string;
  emailVerifiedAt: Date | null;
  isPlatformAdmin: boolean;
};

export type ValidSession = {
  sessionId: string;
  activeTenantId: string | null;
  persistent: boolean;
  expiresAt: Date;
  user: SessionUser;
};

export async function createSession(
  userId: string,
  opts: { persistent: boolean; ip?: string | null; userAgent?: string | null; activeTenantId?: string | null },
): Promise<{ token: string; expiresAt: Date }> {
  const db = await getDb();
  const token = generateToken();
  const expiresAt = new Date(Date.now() + (opts.persistent ? PERSISTENT_TTL_MS : SHORT_TTL_MS));
  await db.insert(userSessions).values({
    id: sha256Hex(token),
    userId,
    persistent: opts.persistent,
    expiresAt,
    ip: opts.ip ?? null,
    userAgent: opts.userAgent?.slice(0, 300) ?? null,
    activeTenantId: opts.activeTenantId ?? null,
  });
  return { token, expiresAt };
}

/** Validate a raw token. Extends the session when past half its lifetime (sliding expiry). */
export async function validateSessionToken(token: string): Promise<ValidSession | null> {
  if (!token || token.length > 128) return null;
  const db = await getDb();
  const id = sha256Hex(token);
  const [row] = await db
    .select({
      sessionId: userSessions.id,
      activeTenantId: userSessions.activeTenantId,
      persistent: userSessions.persistent,
      expiresAt: userSessions.expiresAt,
      lastSeenAt: userSessions.lastSeenAt,
      user: {
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        emailVerifiedAt: users.emailVerifiedAt,
        isPlatformAdmin: users.isPlatformAdmin,
      },
    })
    .from(userSessions)
    .innerJoin(users, eq(users.id, userSessions.userId))
    .where(eq(userSessions.id, id))
    .limit(1);
  if (!row) return null;
  const now = Date.now();
  if (row.expiresAt.getTime() <= now) {
    await db.delete(userSessions).where(eq(userSessions.id, id));
    return null;
  }
  const ttl = row.persistent ? PERSISTENT_TTL_MS : SHORT_TTL_MS;
  let expiresAt = row.expiresAt;
  if (expiresAt.getTime() - now < ttl / 2) {
    expiresAt = new Date(now + ttl);
    await db.update(userSessions).set({ expiresAt, lastSeenAt: new Date() }).where(eq(userSessions.id, id));
  } else if (now - row.lastSeenAt.getTime() > 5 * 60_000) {
    await db.update(userSessions).set({ lastSeenAt: new Date() }).where(eq(userSessions.id, id));
  }
  return { sessionId: row.sessionId, activeTenantId: row.activeTenantId, persistent: row.persistent, expiresAt, user: row.user };
}

export async function invalidateSession(sessionId: string): Promise<void> {
  const db = await getDb();
  await db.delete(userSessions).where(eq(userSessions.id, sessionId));
}

export async function invalidateUserSessions(userId: string, exceptSessionId?: string): Promise<void> {
  const db = await getDb();
  await db
    .delete(userSessions)
    .where(exceptSessionId ? and(eq(userSessions.userId, userId), ne(userSessions.id, exceptSessionId)) : eq(userSessions.userId, userId));
}

export async function setActiveTenant(sessionId: string, tenantId: string | null): Promise<void> {
  const db = await getDb();
  await db.update(userSessions).set({ activeTenantId: tenantId }).where(eq(userSessions.id, sessionId));
}

export async function listUserSessions(userId: string) {
  const db = await getDb();
  return db
    .select({
      id: userSessions.id,
      createdAt: userSessions.createdAt,
      lastSeenAt: userSessions.lastSeenAt,
      ip: userSessions.ip,
      userAgent: userSessions.userAgent,
      expiresAt: userSessions.expiresAt,
    })
    .from(userSessions)
    .where(and(eq(userSessions.userId, userId), gt(userSessions.expiresAt, new Date())));
}

export async function purgeExpiredSessions(): Promise<void> {
  const db = await getDb();
  await db.delete(userSessions).where(lt(userSessions.expiresAt, new Date()));
}
