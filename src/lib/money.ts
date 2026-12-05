/**
 * Money handling.
 *
 * The database stores money as NUMERIC(14,2) (strings in JS). All arithmetic in
 * application code happens on integer minor units (paisa / cents) using BigInt,
 * never on floating point numbers.
 */

export type Minor = bigint;

const MONEY_RE = /^-?\d{1,12}(\.\d{1,2})?$/;

/** Parse a decimal string ("1250", "1250.5", "-3.25") into minor units. */
export function toMinor(value: string | number | null | undefined): Minor {
  if (value === null || value === undefined || value === "") return BigInt(0);
  const str = typeof value === "number" ? numberToDecimalString(value) : value.trim().replace(/,/g, "");
  if (!MONEY_RE.test(str)) throw new Error(`Invalid money amount: ${String(value)}`);
  const negative = str.startsWith("-");
  const [whole, frac = ""] = (negative ? str.slice(1) : str).split(".");
  const minor = BigInt(whole) * BigInt(100) + BigInt((frac + "00").slice(0, 2));
  return negative ? -minor : minor;
}

function numberToDecimalString(n: number): string {
  if (!Number.isFinite(n)) throw new Error("Invalid money amount");
  if (Number.isInteger(n)) return n.toString();
  // Only used for integer-ish numeric literals coming from trusted code/tests.
  return n.toFixed(2);
}

export function isValidMoney(value: string): boolean {
  return MONEY_RE.test(value.trim().replace(/,/g, ""));
}

/** Format minor units back into a NUMERIC string with 2 decimals. */
export function fromMinor(minor: Minor): string {
  const negative = minor < BigInt(0);
  const abs = negative ? -minor : minor;
  const whole = abs / BigInt(100);
  const frac = (abs % BigInt(100)).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${whole.toString()}.${frac}`;
}

/** Integer division rounding half away from zero. */
export function divRound(a: bigint, b: bigint): bigint {
  if (b === BigInt(0)) throw new Error("Division by zero");
  const negative = (a < BigInt(0)) !== (b < BigInt(0));
  const absA = a < BigInt(0) ? -a : a;
  const absB = b < BigInt(0) ? -b : b;
  const q = (absA * BigInt(2) + absB) / (absB * BigInt(2));
  return negative ? -q : q;
}

/** Apply a rate in basis points (1700 = 17%) to an amount in minor units. */
export function applyBps(amount: Minor, bps: number): Minor {
  return divRound(amount * BigInt(bps), BigInt(10000));
}

export function sumMinor(values: Iterable<Minor>): Minor {
  let total = BigInt(0);
  for (const v of values) total += v;
  return total;
}

export function minMinor(a: Minor, b: Minor): Minor {
  return a < b ? a : b;
}

/** Database unit costs retain fractional paisa. Round those only at the display boundary. */
function displayMinor(value: string | Minor | null | undefined): Minor {
  if (typeof value === "bigint") return value;
  if (value === null || value === undefined || value === "") return BigInt(0);
  const raw = value.trim().replace(/,/g, "");
  const match = /^(-?)(\d{1,18})(?:\.(\d{1,20}))?$/.exec(raw);
  if (!match) throw new Error(`Invalid money amount: ${String(value)}`);
  const fraction = match[3] ?? "";
  const scale = BigInt(10) ** BigInt(fraction.length);
  const exact = BigInt(match[2]) * scale + BigInt(fraction || "0");
  return divRound((match[1] ? -exact : exact) * BigInt(100), scale);
}

/** Display formatting, e.g. "Rs 12,500.00". Accepts database decimals or minor units. */
export function formatMoney(value: string | Minor | null | undefined, currency = "PKR"): string {
  const minor = displayMinor(value);
  const str = fromMinor(minor);
  const negative = str.startsWith("-");
  const [whole, frac] = (negative ? str.slice(1) : str).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const symbol = currency === "PKR" ? "Rs" : currency;
  return `${negative ? "−" : ""}${symbol} ${grouped}.${frac}`;
}

/** For plain, big numbers people read at a glance: "Rs 12,500" (paisa shown only when there are some). */
export function formatRupees(value: string | Minor | null | undefined, currency = "PKR"): string {
  const full = formatMoney(value, currency);
  return full.endsWith(".00") ? full.slice(0, -3) : full;
}

/** Compact display for KPI tiles: "Rs 1.25M", "Rs 12.5K". */
export function formatMoneyCompact(value: string | Minor | null | undefined, currency = "PKR"): string {
  const minor = displayMinor(value);
  const symbol = currency === "PKR" ? "Rs" : currency;
  const negative = minor < BigInt(0);
  const abs = negative ? -minor : minor;
  const units = abs / BigInt(100);
  const fmt = (div: bigint, suffix: string) => {
    const tenths = divRound(units * BigInt(10), div);
    const whole = tenths / BigInt(10);
    const frac = tenths % BigInt(10);
    return `${whole.toString()}${frac === BigInt(0) ? "" : "." + frac.toString()}${suffix}`;
  };
  let body: string;
  if (units >= BigInt(10_000_000)) body = fmt(BigInt(1_000_000), "M");
  else if (units >= BigInt(100_000)) body = fmt(BigInt(1_000), "K");
  else return formatMoney(minor, currency);
  return `${negative ? "−" : ""}${symbol} ${body}`;
}
