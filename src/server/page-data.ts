import "server-only";
import { notFound } from "next/navigation";
import type { Tx } from "@/db/client";
import { withTenant, type TenantScope } from "@/db/tenant";
import { NotFoundError } from "@/lib/errors";

function isInvalidId(err: unknown): boolean {
  // PostgreSQL 22P02 = invalid_text_representation (e.g. a malformed UUID in the URL).
  let e: unknown = err;
  for (let i = 0; i < 3 && e && typeof e === "object"; i++) {
    if ((e as { code?: string }).code === "22P02") return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}

/**
 * Tenant-scoped data loading for pages: a record that doesn't exist (or isn't
 * this business's) renders the 404 page instead of an error.
 */
export async function pageData<T>(scope: TenantScope, fn: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await withTenant(scope, fn);
  } catch (err) {
    if (err instanceof NotFoundError || isInvalidId(err)) notFound();
    throw err;
  }
}
