/**
 * Domain error types. Services throw these; route handlers and server actions
 * translate them into safe client responses. Anything else is treated as an
 * unexpected failure and never exposed verbatim.
 */

import { msg } from "@/i18n/msg";
import { interpolate } from "@/i18n/translate-core";

export type AppErrorCode =
  | "VALIDATION"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "INTERNAL";

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly status: number;
  readonly fieldErrors?: Record<string, string[]>;
  /** The English message before placeholders were filled in: the translation key. */
  readonly template: string;
  /** Values for `{name}` placeholders in the template. */
  params?: Record<string, string | number>;

  constructor(code: AppErrorCode, message: string, status: number, fieldErrors?: Record<string, string[]>) {
    super(message);
    this.template = message;
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.fieldErrors = fieldErrors;
  }

  /** Attach placeholder values: `new ConflictError(msg(TEMPLATE)).with({ n })`. `message` becomes the filled-in English; `template` stays the translation key. */
  with(params: Record<string, string | number>): this {
    this.params = params;
    this.message = interpolate(this.template, params);
    return this;
  }
}

export class ValidationError extends AppError {
  constructor(message: string = msg("Please check what you entered and try again."), fieldErrors?: Record<string, string[]>) {
    super("VALIDATION", message, 422, fieldErrors);
  }
}
export class UnauthenticatedError extends AppError {
  constructor(message: string = msg("Please sign in to continue.")) {
    super("UNAUTHENTICATED", message, 401);
  }
}
export class ForbiddenError extends AppError {
  constructor(message: string = msg("You don't have permission to do this. Ask the shop owner if you need it.")) {
    super("FORBIDDEN", message, 403);
  }
}
export class NotFoundError extends AppError {
  constructor(message: string = msg("We couldn't find that. It may have been removed.")) {
    super("NOT_FOUND", message, 404);
  }
}
export class ConflictError extends AppError {
  constructor(message: string) {
    super("CONFLICT", message, 409);
  }
}
export class RateLimitedError extends AppError {
  constructor(message: string = msg("Too many attempts. Please wait a few minutes, then try again.")) {
    super("RATE_LIMITED", message, 429);
  }
}

export function isAppError(e: unknown): e is AppError {
  return e instanceof AppError;
}

/** Turn a zod error into field errors keyed by dotted path. */
export function zodFieldErrors(issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>) {
  const out: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = issue.path.map(String).join(".") || "_form";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}
