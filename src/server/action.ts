import "server-only";
import { unstable_rethrow } from "next/navigation";
import { isAppError } from "@/lib/errors";
import { getT } from "@/i18n/server";
import { log } from "./log";

export type ActionState<T = unknown> = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string[]>;
  data?: T;
  /** Changes on every submission so clients can react to repeated results. */
  at?: number;
};

export const idle: ActionState = { ok: false };

/**
 * Wrap a server action body: domain errors become user-facing messages,
 * unexpected errors are logged with a reference id and reported generically.
 * Next.js control-flow errors (redirect, notFound) are re-thrown.
 */
export async function runAction<T>(fn: () => Promise<{ message?: string; data?: T } | void>): Promise<ActionState<T>> {
  try {
    const r = await fn();
    const t = await getT();
    return { ok: true, message: r?.message ? t(r.message) : undefined, data: r?.data, at: Date.now() };
  } catch (err) {
    unstable_rethrow(err);
    const t = await getT();
    if (isAppError(err)) {
      // Messages are English source strings; translate them for the user's language here.
      const fieldErrors = err.fieldErrors
        ? Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v.map((m) => t(m, err.params))]))
        : undefined;
      return { ok: false, message: t(err.template, err.params), fieldErrors, at: Date.now() };
    }
    const ref = crypto.randomUUID().slice(0, 8);
    log("error", "action_failed", { ref, error: err });
    return { ok: false, message: t("Sorry, something went wrong, so nothing was saved. Please try again. (Ref: {ref})", { ref }), at: Date.now() };
  }
}

/** Convert FormData into a plain object; repeated keys become arrays. */
export function formToObject(form: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of form.entries()) {
    if (key.startsWith("$ACTION")) continue;
    const v = value;
    if (key in out) {
      const prev = out[key];
      out[key] = Array.isArray(prev) ? [...prev, v] : [prev, v];
    } else out[key] = v;
  }
  return out;
}
