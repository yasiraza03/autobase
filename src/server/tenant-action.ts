import "server-only";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { Tx } from "@/db/client";
import { withTenant } from "@/db/tenant";
import { runAction, type ActionState } from "./action";
import { requireTenantForAction, type TenantContext } from "./context";
import type { Permission } from "./permissions";

type Result<T> = { message?: string; data?: T; redirect?: string } | void;

/**
 * Standard server-action body for tenant data: authenticates, checks the
 * permission, runs `fn` in an RLS-scoped transaction, maps errors to an
 * ActionState, refreshes the page and optionally redirects after commit.
 */
export async function tenantAction<T = unknown>(permission: Permission | undefined, fn: (tx: Tx, ctx: TenantContext) => Promise<Result<T>>): Promise<ActionState<T>> {
  let to: string | undefined;
  const state = await runAction<T>(async () => {
    const ctx = await requireTenantForAction(permission);
    const r = await withTenant(ctx, (tx) => fn(tx, ctx));
    if (r && r.redirect) to = r.redirect;
    return r ? { message: r.message, data: r.data } : undefined;
  });
  if (state.ok) {
    if (to) redirect(to);
    refresh();
  }
  return state;
}

/** Checkbox value from a form ("on" when ticked). */
export function bool(form: FormData, name: string): boolean {
  const v = form.get(name);
  return v === "on" || v === "true" || v === "1";
}

/** Text value or undefined for empty strings. */
export function str(form: FormData, name: string): string | undefined {
  const v = form.get(name);
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return t === "" ? undefined : t;
}

/**
 * For plain `<form action>` buttons without a result UI: same as tenantAction
 * but failures surface through the nearest error boundary instead of a message.
 */
export async function tenantVoid(permission: Permission | undefined, fn: (tx: Tx, ctx: TenantContext) => Promise<Result<unknown>>): Promise<void> {
  const state = await tenantAction(permission, fn);
  if (!state.ok) throw new Error(state.message ?? "The action failed.");
}
