"use server";

import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "@/db/client";
import { users } from "@/db/schema";
import { isLocale, LOCALE_COOKIE } from "@/i18n/config";
import { getSession } from "@/server/context";

/** Remember the language on this device, and on the account (for emails) when signed in. */
export async function saveLocaleAction(locale: string): Promise<void> {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 31_536_000, sameSite: "lax" });
  const session = await getSession();
  if (!session) return;
  const db = await getDb();
  await db.update(users).set({ locale }).where(eq(users.id, session.user.id));
}
