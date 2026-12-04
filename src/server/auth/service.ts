import "server-only";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { authTokens, users } from "@/db/schema";
import { ValidationError, UnauthenticatedError, zodFieldErrors } from "@/lib/errors";
import { audit } from "../audit";
import { appUrl, sendMail } from "../mail";
import { burnPasswordCheck, generateToken, hashPassword, sha256Hex, verifyPassword } from "./crypto";
import { clearRateLimit, consumeRateLimit, enforceRateLimit } from "./rate-limit";
import { createSession, invalidateUserSessions } from "./sessions";

export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(128, "Use at most 128 characters.");

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, "Enter your full name.").max(120),
    email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254),
    password: passwordSchema,
    confirmPassword: z.string(),
    acceptTerms: z.literal(true, { error: "You must accept the terms to continue." }),
  })
  .refine((d) => d.password === d.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match." })
  .refine((d) => d.password.toLowerCase() !== d.email, { path: ["password"], message: "Password must not be your email." });

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password.").max(128),
  remember: z.boolean().default(false),
});

export type RequestMeta = { ip: string | null; userAgent: string | null };

const VERIFY_TTL_MS = 48 * 3_600_000;
const RESET_TTL_MS = 60 * 60_000;
const MAX_FAILED_LOGINS = 10;
const LOCKOUT_MS = 15 * 60_000;

function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const r = schema.safeParse(input);
  if (!r.success) throw new ValidationError("Some fields need attention.", zodFieldErrors(r.error.issues));
  return r.data;
}

async function issueToken(userId: string, purpose: "verify_email" | "reset_password", ttlMs: number): Promise<string> {
  const db = await getDb();
  const token = generateToken();
  await db.insert(authTokens).values({ userId, purpose, tokenHash: sha256Hex(token), expiresAt: new Date(Date.now() + ttlMs) });
  return token;
}

/**
 * Registration never reveals whether an email is already registered: in both
 * cases the caller shows "check your inbox". Existing owners get a notice email.
 */
export async function registerUser(input: unknown, meta: RequestMeta & { inviteToken?: string | null }): Promise<{ email: string }> {
  const data = parse(registerSchema, input);
  await enforceRateLimit(`register:ip:${meta.ip ?? "unknown"}`, 10, 3600);
  const db = await getDb();
  const [existing] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${data.email}`).limit(1);
  if (existing) {
    await sendMail({
      to: data.email,
      subject: "Someone tried to create an Autobase account with your email",
      body: `An account already exists for this email address.\n\nSign in: ${appUrl("/login")}\nForgot your password? ${appUrl("/forgot-password")}\n\nIf this wasn't you, you can ignore this message.`,
    });
    return { email: data.email };
  }
  const passwordHash = await hashPassword(data.password);
  const [user] = await db
    .insert(users)
    .values({ email: data.email, fullName: data.fullName, passwordHash, pendingInviteToken: meta.inviteToken ?? null })
    .returning({ id: users.id });
  const token = await issueToken(user.id, "verify_email", VERIFY_TTL_MS);
  await sendMail({
    to: data.email,
    subject: "Verify your email for Autobase",
    body: `Hi ${data.fullName},\n\nConfirm your email address to finish creating your account:\n${appUrl(`/verify-email?token=${token}`)}\n\nThis link expires in 48 hours.`,
  });
  await audit(db, { tenantId: null, actorUserId: user.id, action: "auth.register", entityType: "user", entityId: user.id, ip: meta.ip });
  return { email: data.email };
}

export async function resendVerification(email: string, meta: RequestMeta): Promise<void> {
  const normalized = email.trim().toLowerCase();
  await enforceRateLimit(`verify-resend:${normalized}`, 3, 3600);
  await enforceRateLimit(`verify-resend:ip:${meta.ip ?? "unknown"}`, 10, 3600);
  const db = await getDb();
  const [user] = await db
    .select({ id: users.id, fullName: users.fullName, verified: users.emailVerifiedAt })
    .from(users)
    .where(sql`lower(${users.email}) = ${normalized}`)
    .limit(1);
  if (!user || user.verified) return;
  const token = await issueToken(user.id, "verify_email", VERIFY_TTL_MS);
  await sendMail({
    to: normalized,
    subject: "Verify your email for Autobase",
    body: `Hi ${user.fullName},\n\nConfirm your email address:\n${appUrl(`/verify-email?token=${token}`)}\n\nThis link expires in 48 hours.`,
  });
}

/** Consume a single-use token. Returns the user id or null when invalid/expired/used. */
async function consumeToken(token: string, purpose: "verify_email" | "reset_password"): Promise<string | null> {
  if (!token || token.length > 128) return null;
  const db = await getDb();
  const [row] = await db
    .update(authTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(authTokens.tokenHash, sha256Hex(token)),
        eq(authTokens.purpose, purpose),
        isNull(authTokens.usedAt),
        gt(authTokens.expiresAt, new Date()),
      ),
    )
    .returning({ userId: authTokens.userId });
  return row?.userId ?? null;
}

export async function verifyEmail(token: string, meta: RequestMeta): Promise<boolean> {
  const userId = await consumeToken(token, "verify_email");
  if (!userId) return false;
  const db = await getDb();
  await db.update(users).set({ emailVerifiedAt: new Date() }).where(and(eq(users.id, userId), isNull(users.emailVerifiedAt)));
  await audit(db, { tenantId: null, actorUserId: userId, action: "auth.email_verified", entityType: "user", entityId: userId, ip: meta.ip });
  return true;
}

export class EmailNotVerifiedError extends Error {
  constructor(readonly email: string) {
    super("Please verify your email address before signing in.");
  }
}

export async function login(input: unknown, meta: RequestMeta): Promise<{ token: string; expiresAt: Date; persistent: boolean; userId: string }> {
  const data = parse(loginSchema, input);
  await enforceRateLimit(`login:ip:${meta.ip ?? "unknown"}`, 30, 600);
  await enforceRateLimit(`login:email:${data.email}`, 10, 900);
  const db = await getDb();
  const [user] = await db
    .select({
      id: users.id,
      passwordHash: users.passwordHash,
      emailVerifiedAt: users.emailVerifiedAt,
      failedLoginCount: users.failedLoginCount,
      lockedUntil: users.lockedUntil,
    })
    .from(users)
    .where(sql`lower(${users.email}) = ${data.email}`)
    .limit(1);

  const generic = new UnauthenticatedError("Incorrect email or password.");
  if (!user) {
    await burnPasswordCheck(data.password);
    throw generic;
  }
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    await burnPasswordCheck(data.password);
    await audit(db, { tenantId: null, actorUserId: user.id, action: "auth.login_locked", ip: meta.ip });
    throw generic;
  }
  const ok = await verifyPassword(user.passwordHash, data.password);
  if (!ok) {
    const failed = user.failedLoginCount + 1;
    await db
      .update(users)
      .set({ failedLoginCount: failed, lockedUntil: failed >= MAX_FAILED_LOGINS ? new Date(Date.now() + LOCKOUT_MS) : null })
      .where(eq(users.id, user.id));
    await audit(db, { tenantId: null, actorUserId: user.id, action: "auth.login_failed", ip: meta.ip });
    throw generic;
  }
  if (!user.emailVerifiedAt) throw new EmailNotVerifiedError(data.email);

  await db.update(users).set({ failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() }).where(eq(users.id, user.id));
  await clearRateLimit(`login:email:${data.email}`);
  const session = await createSession(user.id, { persistent: data.remember, ip: meta.ip, userAgent: meta.userAgent });
  await audit(db, { tenantId: null, actorUserId: user.id, action: "auth.login", ip: meta.ip });
  return { ...session, persistent: data.remember, userId: user.id };
}

/** Always resolves the same way whether or not the email exists. */
export async function requestPasswordReset(email: string, meta: RequestMeta): Promise<void> {
  const normalized = z.string().trim().toLowerCase().email().safeParse(email);
  if (!normalized.success) return;
  await enforceRateLimit(`reset:ip:${meta.ip ?? "unknown"}`, 10, 3600);
  const { allowed } = await consumeRateLimit(`reset:email:${normalized.data}`, 3, 3600);
  if (!allowed) return;
  const db = await getDb();
  const [user] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${normalized.data}`).limit(1);
  if (!user) return;
  const token = await issueToken(user.id, "reset_password", RESET_TTL_MS);
  await sendMail({
    to: normalized.data,
    subject: "Reset your Autobase password",
    body: `We received a request to reset your password.\n\nReset it here (valid for 60 minutes, single use):\n${appUrl(`/reset-password?token=${token}`)}\n\nIf you didn't request this, you can ignore this email; your password stays the same.`,
  });
  await audit(db, { tenantId: null, actorUserId: user.id, action: "auth.password_reset_requested", ip: meta.ip });
}

export const resetPasswordSchema = z
  .object({ token: z.string().min(10).max(128), password: passwordSchema, confirmPassword: z.string() })
  .refine((d) => d.password === d.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match." });

export async function resetPassword(input: unknown, meta: RequestMeta): Promise<boolean> {
  const data = parse(resetPasswordSchema, input);
  await enforceRateLimit(`reset-confirm:ip:${meta.ip ?? "unknown"}`, 20, 3600);
  const userId = await consumeToken(data.token, "reset_password");
  if (!userId) return false;
  const db = await getDb();
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(data.password), failedLoginCount: 0, lockedUntil: null, emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())` })
    .where(eq(users.id, userId));
  // Invalidate every other outstanding reset token and every session.
  await db
    .update(authTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(authTokens.userId, userId), eq(authTokens.purpose, "reset_password"), isNull(authTokens.usedAt)));
  await invalidateUserSessions(userId);
  await audit(db, { tenantId: null, actorUserId: userId, action: "auth.password_reset", ip: meta.ip });
  return true;
}

export async function changePassword(userId: string, current: string, next: string, keepSessionId: string, meta: RequestMeta): Promise<void> {
  const parsed = passwordSchema.safeParse(next);
  if (!parsed.success) throw new ValidationError("Choose a stronger password.", { newPassword: parsed.error.issues.map((i) => i.message) });
  const db = await getDb();
  const [user] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, userId));
  if (!user || !(await verifyPassword(user.passwordHash, current))) {
    throw new ValidationError("Current password is incorrect.", { currentPassword: ["Current password is incorrect."] });
  }
  await db.update(users).set({ passwordHash: await hashPassword(next) }).where(eq(users.id, userId));
  await invalidateUserSessions(userId, keepSessionId);
  await audit(db, { tenantId: null, actorUserId: userId, action: "auth.password_changed", ip: meta.ip });
}
