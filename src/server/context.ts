import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { memberBranches, tenantUsers, tenants } from "@/db/schema";
import { ForbiddenError, UnauthenticatedError } from "@/lib/errors";
import { can, type ServiceContext } from "./authz";
import type { Permission, Role } from "./permissions";
import { PERSIST_COOKIE, SESSION_COOKIE, setActiveTenant, validateSessionToken, type SessionUser, type ValidSession } from "./auth/sessions";

export type { ServiceContext } from "./authz";
export { can, assertCan } from "./authz";

export type TenantSettings = typeof tenants.$inferSelect;

export type TenantContext = ServiceContext & {
  sessionId: string;
  user: SessionUser;
  settings: TenantSettings;
  memberships: { tenantId: string; name: string; role: Role }[];
};

export const getRequestMeta = cache(async () => {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return { ip: forwarded || h.get("x-real-ip") || null, userAgent: h.get("user-agent") };
});

export const getSession = cache(async (): Promise<ValidSession | null> => {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return validateSessionToken(token);
});

/** Pages that need a signed-in, verified user (but not necessarily a business). */
export async function requireUser(): Promise<ValidSession> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.user.emailVerifiedAt) redirect("/login?unverified=1");
  return session;
}

async function loadMemberships(userId: string) {
  const db = await getDb();
  return db
    .select({ tenantId: tenantUsers.tenantId, membershipId: tenantUsers.id, role: tenantUsers.role, allBranches: tenantUsers.allBranches, name: tenants.name })
    .from(tenantUsers)
    .innerJoin(tenants, eq(tenants.id, tenantUsers.tenantId))
    .where(and(eq(tenantUsers.userId, userId), eq(tenantUsers.status, "active")))
    .orderBy(asc(tenantUsers.createdAt));
}

/**
 * Resolve the active tenant for the session from server-side membership data.
 * The browser never supplies tenant_id.
 */
const resolveTenantContext = cache(async (): Promise<TenantContext | "no-session" | "unverified" | "no-tenant"> => {
  const session = await getSession();
  if (!session) return "no-session";
  if (!session.user.emailVerifiedAt) return "unverified";
  const memberships = await loadMemberships(session.user.id);
  if (memberships.length === 0) return "no-tenant";
  let active = memberships.find((m) => m.tenantId === session.activeTenantId);
  if (!active) {
    active = memberships[0];
    await setActiveTenant(session.sessionId, active.tenantId);
  }
  const db = await getDb();
  const [settings] = await db.select().from(tenants).where(eq(tenants.id, active.tenantId));
  let allowedBranchIds: string[] | null = null;
  if (!active.allBranches) {
    const rows = await db.select({ branchId: memberBranches.branchId }).from(memberBranches).where(eq(memberBranches.tenantUserId, active.membershipId));
    allowedBranchIds = rows.map((r) => r.branchId);
  }
  return {
    tenantId: active.tenantId,
    userId: session.user.id,
    role: active.role,
    allowedBranchIds,
    tenant: settings,
    sessionId: session.sessionId,
    user: session.user,
    settings,
    memberships: memberships.map((m) => ({ tenantId: m.tenantId, name: m.name, role: m.role })),
  };
});

/** For onboarding pages: returns the context even if onboarding is incomplete. */
export async function getTenantContextOrNull(): Promise<TenantContext | null> {
  const r = await resolveTenantContext();
  return typeof r === "string" ? null : r;
}

/** For app pages: signed in, verified, member of a business that finished onboarding. */
export async function requireTenant(permission?: Permission): Promise<TenantContext> {
  const r = await resolveTenantContext();
  if (r === "no-session") redirect("/login");
  if (r === "unverified") redirect("/login?unverified=1");
  if (r === "no-tenant") redirect("/onboarding");
  if (!r.settings.onboardingCompletedAt) redirect("/onboarding");
  if (permission && !can(r, permission)) redirect("/forbidden");
  return r;
}

/** For server actions and route handlers: throws instead of redirecting. */
export async function requireTenantForAction(permission?: Permission): Promise<TenantContext> {
  const r = await resolveTenantContext();
  if (typeof r === "string") throw new UnauthenticatedError();
  if (permission && !can(r, permission)) throw new ForbiddenError();
  return r;
}

export async function setSessionCookie(token: string, expiresAt: Date, persistent: boolean) {
  const store = await cookies();
  const secure = process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "true";
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    ...(persistent ? { expires: expiresAt } : {}),
  });
  if (persistent) store.set(PERSIST_COOKIE, "1", { httpOnly: true, secure, sameSite: "lax", path: "/", expires: expiresAt });
  else store.delete(PERSIST_COOKIE);
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  store.delete(PERSIST_COOKIE);
}
