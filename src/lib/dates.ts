/**
 * Timestamps are stored in UTC (timestamptz). Business-day boundaries and
 * display use the tenant's configured IANA timezone (default Asia/Karachi).
 */

export const DEFAULT_TZ = "Asia/Karachi";

/** Offset in minutes of `tz` relative to UTC at a given instant. */
function tzOffsetMinutes(at: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** YYYY-MM-DD of `at` in timezone `tz`. */
export function localDateString(at: Date, tz: string = DEFAULT_TZ): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** UTC instant at which local date `ymd` (YYYY-MM-DD) starts in `tz`. */
export function startOfLocalDay(ymd: string, tz: string = DEFAULT_TZ): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d));
  const offset = tzOffsetMinutes(guess, tz);
  return new Date(guess.getTime() - offset * 60000);
}

export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export type DateRange = { from: string; to: string; label: string };

/** Resolve a preset or explicit range into inclusive local dates. */
export function resolveRange(
  params: { range?: string; from?: string; to?: string },
  tz: string = DEFAULT_TZ,
): DateRange {
  const today = localDateString(new Date(), tz);
  const isYmd = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
  if (params.range === "custom" && isYmd(params.from) && isYmd(params.to)) {
    const [from, to] = params.from! <= params.to! ? [params.from!, params.to!] : [params.to!, params.from!];
    return { from, to, label: `${from} → ${to}` };
  }
  switch (params.range) {
    case "today":
      return { from: today, to: today, label: "Today" };
    case "7d":
      return { from: addDays(today, -6), to: today, label: "Last 7 days" };
    case "90d":
      return { from: addDays(today, -89), to: today, label: "Last 90 days" };
    case "mtd":
      return { from: today.slice(0, 8) + "01", to: today, label: "Month to date" };
    case "30d":
    default:
      return { from: addDays(today, -29), to: today, label: "Last 30 days" };
  }
}

/** Convert inclusive local date range into a half-open UTC instant range. */
export function rangeToInstants(range: { from: string; to: string }, tz: string = DEFAULT_TZ) {
  return { start: startOfLocalDay(range.from, tz), end: startOfLocalDay(addDays(range.to, 1), tz) };
}

export function formatDateTime(value: Date | string | null | undefined, tz: string = DEFAULT_TZ): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function formatDate(value: Date | string | null | undefined, tz: string = DEFAULT_TZ): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "2-digit", month: "short", year: "numeric" }).format(d);
}

export function daysBetween(a: Date, b: Date): number {
  return Math.floor((b.getTime() - a.getTime()) / 86_400_000);
}
