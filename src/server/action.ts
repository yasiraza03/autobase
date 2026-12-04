import "server-only";
import { unstable_rethrow } from "next/navigation";
import { isAppError } from "@/lib/errors";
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
    return { ok: true, message: r?.message, data: r?.data, at: Date.now() };
  } catch (err) {
    unstable_rethrow(err);
    if (isAppError(err)) return { ok: false, message: err.message, fieldErrors: err.fieldErrors, at: Date.now() };
    const ref = crypto.randomUUID().slice(0, 8);
    log("error", "action_failed", { ref, error: err });
    return { ok: false, message: `Something went wrong. Nothing was saved. (ref ${ref})`, at: Date.now() };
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
