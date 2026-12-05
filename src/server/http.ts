import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { AppError, isAppError } from "@/lib/errors";
import { getT } from "@/i18n/server";
import { msg } from "@/i18n/msg";
import { log } from "./log";

/**
 * API response conventions:
 *   success → { data, meta? }
 *   failure → { error: { code, message, fieldErrors? } }
 */
export function ok<T>(data: T, init?: ResponseInit & { meta?: Record<string, unknown> }) {
  return NextResponse.json({ data, ...(init?.meta ? { meta: init.meta } : {}) }, init);
}

/** Error body in the requester's language (codes stay English for programs). */
export async function errorResponse(err: unknown) {
  const t = await getT().catch(() => (s: string) => s);
  if (isAppError(err)) {
    const fieldErrors = err.fieldErrors
      ? Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v.map((m) => t(m, err.params))]))
      : undefined;
    return NextResponse.json({ error: { code: err.code, message: t(err.template, err.params), fieldErrors } }, { status: err.status });
  }
  const ref = crypto.randomUUID().slice(0, 8);
  log("error", "api_failed", { ref, error: err });
  return NextResponse.json({ error: { code: "INTERNAL", message: t("Sorry, something went wrong. Please try again. (Ref: {ref})", { ref }) } }, { status: 500 });
}

/**
 * CSRF defence for cookie-authenticated mutation endpoints: the request must
 * come from our own origin (Origin header or Sec-Fetch-Site).
 */
export function assertSameOrigin(req: NextRequest) {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") throw new CsrfError();
  const origin = req.headers.get("origin");
  if (origin) {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (!host || new URL(origin).host !== host) throw new CsrfError();
  } else if (!site) {
    throw new CsrfError();
  }
}

class CsrfError extends AppError {
  constructor() {
    super("FORBIDDEN", msg("This request was blocked for safety. Please reload the page and try again."), 403);
  }
}

export function handle(fn: (req: NextRequest) => Promise<Response>) {
  return async (req: NextRequest) => {
    try {
      return await fn(req);
    } catch (err) {
      return errorResponse(err);
    }
  };
}
