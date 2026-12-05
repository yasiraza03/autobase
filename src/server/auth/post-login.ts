import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { users } from "@/db/schema";
import { acceptInvitation } from "@/server/modules/tenants/service";
import { log } from "@/server/log";

/** If the user registered from an invitation link, join that business now. */
export async function acceptPendingInvite(userId: string): Promise<void> {
  const db = await getDb();
  const [u] = await db.select({ email: users.email, token: users.pendingInviteToken }).from(users).where(eq(users.id, userId));
  if (!u?.token) return;
  try {
    await acceptInvitation(u.token, { id: userId, email: u.email });
  } catch (error) {
    // Expired, revoked or for another address: drop the stale token, keep signing in.
    log("warn", "pending_invite_not_accepted", { userId, error });
    await db.update(users).set({ pendingInviteToken: null }).where(eq(users.id, userId));
  }
}

/** Only allow same-site relative redirects. */
export function safeNext(next: unknown, fallback = "/dashboard"): string {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
