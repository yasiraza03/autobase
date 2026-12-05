import "server-only";
import { randomInt } from "node:crypto";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { authTokens, users } from "@/db/schema";
import { ValidationError, UnauthenticatedError, zodFieldErrors } from "@/lib/errors";
import { audit } from "../audit";
import { sendMail } from "../mail";
import { codeEmail, existingAccountEmail, type CodePurpose } from "../emails";
import { isLocale, type Locale } from "@/i18n/config";
import { msg } from "@/i18n/msg";
import { burnPasswordCheck, generateToken, hashPassword, safeEqual, sha256Hex, verifyPassword } from "./crypto";
import { clearRateLimit, consumeRateLimit, enforceRateLimit } from "./rate-limit";
import { createSession, invalidateUserSessions } from "./sessions";

export const passwordSchema = z
  .string()
  .min(10, msg("Password is too short. Use at least 10 letters or numbers."))
  .max(128, msg("Password is too long. Use 128 letters or numbers at most."));

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, msg("Please enter your name.")).max(120),
    email: z.string().trim().toLowerCase().email(msg("This email doesn't look right. Please check it.")).max(254),
    password: passwordSchema,
    confirmPassword: z.string(),
    acceptTerms: z.literal(true, { error: msg("Please tick the box to agree to the terms.") }),
  })
  .refine((d) => d.password === d.confirmPassword, { path: ["confirmPassword"], message: msg("The two passwords don't match. Please type them again.") })
  .refine((d) => d.password.toLowerCase() !== d.email, { path: ["password"], message: msg("Please don't use your email as your password.") });

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(msg("This email doesn't look right. Please check it.")),
  password: z.string().min(1, msg("Please enter your password.")).max(128),
  remember: z.boolean().default(false),
});

export type RequestMeta = { ip: string | null; userAgent: string | null };

const CODE_TTL_MIN = 10;
const MAX_CODE_ATTEMPTS = 5;
const MAX_FAILED_LOGINS = 10;
const LOCKOUT_MS = 15 * 60_000;

function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const r = schema.safeParse(input);
  if (!r.success) throw new ValidationError(msg("Please check what you entered and try again."), zodFieldErrors(r.error.issues));
  return r.data;
}

const normalizeEmail = (email: unknown) => String(email ?? "").trim().toLowerCase();
const codeSchema = z.string().trim().regex(/^\d{6}$/, msg("Please enter all 6 digits of the code from the email."));

/** A 6-digit code from a CSPRNG (no modulo bias: randomInt is uniform). */
function newCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/**
 * Store a fresh one-time code for `purpose` and cancel any earlier unused ones.
 * Stored as `salt:sha256(salt:code)`: the salt keeps hashes unique, and a 6-digit
 * code is only useful for 10 minutes and 5 guesses anyway.
 */
async function issueCode(userId: string, purpose: CodePurpose): Promise<string> {
  const db = await getDb();
  await db.update(authTokens).set({ usedAt: new Date() }).where(and(eq(authTokens.userId, userId), eq(authTokens.purpose, purpose), isNull(authTokens.usedAt)));
  const code = newCode();
  const salt = generateToken(12);
  await db.insert(authTokens).values({ userId, purpose, tokenHash: `${salt}:${sha256Hex(`${salt}:${code}`)}`, expiresAt: new Date(Date.now() + CODE_TTL_MIN * 60_000) });
  return code;
}

/**
 * Check a code for a user. Wrong guesses count against the code; after 5 it is
 * dead and a new one must be requested. Returns true once, then the code is used.
 */
async function consumeCode(userId: string, purpose: CodePurpose, code: string): Promise<boolean> {
  const db = await getDb();
  const [row] = await db
    .select({ id: authTokens.id, tokenHash: authTokens.tokenHash, attempts: authTokens.attempts })
    .from(authTokens)
    .where(and(eq(authTokens.userId, userId), eq(authTokens.purpose, purpose), isNull(authTokens.usedAt), gt(authTokens.expiresAt, new Date())))
    .orderBy(desc(authTokens.createdAt))
    .limit(1);
  if (!row || row.attempts >= MAX_CODE_ATTEMPTS) return false;
  const [salt, hash] = row.tokenHash.split(":");
  if (!hash || !safeEqual(sha256Hex(`${salt}:${code}`), hash)) {
    await db.update(authTokens).set({ attempts: sql`${authTokens.attempts} + 1` }).where(eq(authTokens.id, row.id));
    return false;
  }
  const [used] = await db.update(authTokens).set({ usedAt: new Date() }).where(and(eq(authTokens.id, row.id), isNull(authTokens.usedAt))).returning({ id: authTokens.id });
  return !!used;
}

async function findUserByEmail(email: string) {
  const db = await getDb();
  const [user] = await db
    .select({ id: users.id, fullName: users.fullName, emailVerifiedAt: users.emailVerifiedAt, locale: users.locale })
    .from(users)
    .where(sql`lower(${users.email}) = ${email}`)
    .limit(1);
  return user;
}

async function sendCode(user: { id: string; fullName: string; locale: string }, email: string, purpose: CodePurpose, locale?: Locale) {
  const code = await issueCode(user.id, purpose);
  await sendMail(codeEmail(locale ?? (isLocale(user.locale) ? user.locale : "en"), email, user.fullName, code, purpose, CODE_TTL_MIN));
}

/**
 * Registration never reveals whether an email is already registered: in every
 * case the caller shows "enter the code we sent". A verified account gets a
 * notice email instead; an unverified one gets a fresh code.
 */
export async function registerUser(input: unknown, meta: RequestMeta & { inviteToken?: string | null; locale?: Locale }): Promise<{ email: string }> {
  const data = parse(registerSchema, input);
  await enforceRateLimit(`register:ip:${meta.ip ?? "unknown"}`, 10, 3600);
  const locale = meta.locale ?? "en";
  const db = await getDb();
  const existing = await findUserByEmail(data.email);
  if (existing) {
    const { allowed } = await consumeRateLimit(`code-send:${data.email}`, 5, 3600);
    if (!allowed) return { email: data.email };
    if (existing.emailVerifiedAt) await sendMail(existingAccountEmail(locale, data.email));
    else await sendCode(existing, data.email, "verify_email", locale);
    return { email: data.email };
  }
  const passwordHash = await hashPassword(data.password);
  const [user] = await db
    .insert(users)
    .values({ email: data.email, fullName: data.fullName, passwordHash, pendingInviteToken: meta.inviteToken ?? null, locale })
    .returning({ id: users.id, fullName: users.fullName, locale: users.locale });
  await consumeRateLimit(`code-send:${data.email}`, 5, 3600);
  await audit(db, { tenantId: null, actorUserId: user.id, action: "auth.register", entityType: "user", entityId: user.id, ip: meta.ip });
  await sendCode(user, data.email, "verify_email", locale);
  return { email: data.email };
}

/** Send a new verification code (silently does nothing for unknown or verified emails). */
export async function resendVerification(email: string, meta: RequestMeta & { locale?: Locale }): Promise<void> {
  const normalized = normalizeEmail(email);
  await enforceRateLimit(`code-send:ip:${meta.ip ?? "unknown"}`, 20, 3600);
  await enforceRateLimit(`code-send:${normalized}`, 5, 3600);
  const user = await findUserByEmail(normalized);
  if (!user || user.emailVerifiedAt) return;
  await sendCode(user, normalized, "verify_email", meta.locale);
}

/**
 * Confirm an email with its code. On success returns the user id so the caller
 * can sign the person straight in; returns null for a wrong or expired code.
 */
export async function verifyEmailCode(input: { email: unknown; code: unknown }, meta: RequestMeta): Promise<string | null> {
  const email = normalizeEmail(input.email);
  const code = codeSchema.safeParse(input.code);
  if (!code.success) throw new ValidationError(msg("Please enter all 6 digits of the code from the email."), { code: [msg("Please enter all 6 digits of the code from the email.")] });
  await enforceRateLimit(`code-check:ip:${meta.ip ?? "unknown"}`, 30, 900);
  const user = await findUserByEmail(email);
  if (!user) return null;
  if (user.emailVerifiedAt) return null;
  if (!(await consumeCode(user.id, "verify_email", code.data))) return null;
  const db = await getDb();
  await db.update(users).set({ emailVerifiedAt: new Date() }).where(and(eq(users.id, user.id), isNull(users.emailVerifiedAt)));
  await audit(db, { tenantId: null, actorUserId: user.id, action: "auth.email_verified", entityType: "user", entityId: user.id, ip: meta.ip });
  return user.id;
}

export class EmailNotVerifiedError extends Error {
  constructor(readonly email: string) {
    super(msg("Please verify your email address before signing in."));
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

  const generic = new UnauthenticatedError(msg("Incorrect email or password. Please check and try again."));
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
export async function requestPasswordReset(email: string, meta: RequestMeta & { locale?: Locale }): Promise<void> {
  const normalized = z.string().trim().toLowerCase().email().safeParse(email);
  if (!normalized.success) throw new ValidationError(msg("This email doesn't look right. Please check it."), { email: [msg("This email doesn't look right. Please check it.")] });
  await enforceRateLimit(`reset:ip:${meta.ip ?? "unknown"}`, 10, 3600);
  const { allowed } = await consumeRateLimit(`reset:email:${normalized.data}`, 5, 3600);
  if (!allowed) return;
  const user = await findUserByEmail(normalized.data);
  if (!user) return;
  await sendCode(user, normalized.data, "reset_password", meta.locale);
  const db = await getDb();
  await audit(db, { tenantId: null, actorUserId: user.id, action: "auth.password_reset_requested", ip: meta.ip });
}

export const resetPasswordSchema = z
  .object({ email: z.string().trim().toLowerCase().email(msg("This email doesn't look right. Please check it.")), code: codeSchema, password: passwordSchema, confirmPassword: z.string() })
  .refine((d) => d.password === d.confirmPassword, { path: ["confirmPassword"], message: msg("The two passwords don't match. Please type them again.") });

/** Set a new password with an emailed code. Signs the user out everywhere. */
export async function resetPassword(input: unknown, meta: RequestMeta): Promise<boolean> {
  const data = parse(resetPasswordSchema, input);
  await enforceRateLimit(`code-check:ip:${meta.ip ?? "unknown"}`, 30, 900);
  const user = await findUserByEmail(data.email);
  if (!user) return false;
  if (!(await consumeCode(user.id, "reset_password", data.code))) return false;
  const db = await getDb();
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(data.password), failedLoginCount: 0, lockedUntil: null, emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())` })
    .where(eq(users.id, user.id));
  await invalidateUserSessions(user.id);
  await clearRateLimit(`login:email:${data.email}`);
  await audit(db, { tenantId: null, actorUserId: user.id, action: "auth.password_reset", ip: meta.ip });
  return true;
}

export async function changePassword(userId: string, current: string, next: string, keepSessionId: string, meta: RequestMeta): Promise<void> {
  const parsed = passwordSchema.safeParse(next);
  if (!parsed.success) throw new ValidationError(msg("Please choose a different password."), { newPassword: parsed.error.issues.map((i) => i.message) });
  const db = await getDb();
  const [user] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, userId));
  if (!user || !(await verifyPassword(user.passwordHash, current))) {
    throw new ValidationError(msg("Your current password is wrong. Please try again."), { currentPassword: [msg("Your current password is wrong. Please try again.")] });
  }
  await db.update(users).set({ passwordHash: await hashPassword(next) }).where(eq(users.id, userId));
  await invalidateUserSessions(userId, keepSessionId);
  await audit(db, { tenantId: null, actorUserId: userId, action: "auth.password_changed", ip: meta.ip });
}
