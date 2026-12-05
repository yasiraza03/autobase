/**
 * Deterministic intent classification for the Parts Assistant.
 *
 * This module is the LLM boundary: an optional model-backed interpreter may
 * replace `classify()` later, but it must return one of these typed intents —
 * never SQL or free-form tool calls. Execution always goes through approved
 * services with the caller's permissions.
 */

import { msg } from "@/i18n/msg";

export type Intent =
  | { kind: "sales_summary"; period: "today" | "yesterday" | "week" | "month" }
  | { kind: "replenishment" }
  | { kind: "running_low" }
  | { kind: "draft_purchase_orders" }
  | { kind: "dead_stock"; days: number }
  | { kind: "who_owes" }
  | { kind: "overdue_customers" }
  | { kind: "customer_balance"; name: string }
  | { kind: "cheapest_alternative"; text: string }
  | { kind: "lowest_supplier_price"; text: string }
  | { kind: "stock_check"; text: string }
  | { kind: "compatibility"; text: string }
  | { kind: "help" };

const has = (t: string, re: RegExp) => re.test(t);
/** Urdu script has no \b word boundaries in JS regexes, so Urdu words are matched as plain text. */
const hasAny = (t: string, words: string[]) => words.some((w) => t.includes(w));

const UR_SALES = ["سیل", "فروخت", "بکری", "کمائی", "کمایا", "کمائے", "بیچا", "بیچی", "بیچے"];
const UR_OWE = ["ادھار", "ادہار", "باقی", "بقایا", "قرض", "پیسے دینے", "پیسے لینے"];
const UR_LOW = ["ختم", "کم ہو", "کم رہ", "سٹاک کم", "سامان کم", "مال کم"];
const PERIOD_UR: [string, "today" | "yesterday" | "week" | "month"][] = [["آج", "today"], ["کل", "yesterday"], ["ہفت", "week"], ["مہین", "month"]];

/** Words before "ka udhaar" that are not a customer's name ("mera", "aaj", "sab ka" …). */
const NOT_A_NAME = /^(mera|meri|mere|my|aaj|aj|kal|sab|sub|kis|kon|kaun|customer|customers|gahak|grahak|log|logon|unka|uska|total|kitna|kitne)$/i;

function customerName(raw: string): string | null {
  const q = raw.trim().replace(/[?؟!.]+$/, "");
  const roman = q.match(/^(?:(?:batao|bataen|bataein|dekho|check)\s+)?(.{2,60}?)\s+(?:ka|ki|ke|kay|ky)\s+(?:kitna\s+|kitne\s+|kitni\s+)?(?:udhaar|udhar|udhaar|hisaab|hisab|khata|baqi|baaki|baki|balance|paise|paisay|raqam)\b/i);
  const english = q.match(/how much (?:does|do|did)\s+(.{2,60}?)\s+owe\b/i) ?? q.match(/^(?:what(?:'s| is)\s+)?(.{2,60}?)'s\s+(?:balance|account|udhaar|credit)\b/i);
  const urdu = q.match(/^(.{2,60}?)\s+(?:کا|کی|کے)\s+(?:کتنا\s+|کتنے\s+)?(?:ادھار|حساب|کھاتہ|باقی|بیلنس|پیسے)/);
  const name = (roman ?? english ?? urdu)?.[1]?.trim();
  if (!name || NOT_A_NAME.test(name) || name.split(/\s+/).length > 4) return null;
  return name;
}

export function classify(input: string): Intent {
  const t = ` ${input.toLowerCase().replace(/\s+/g, " ").trim()} `;
  if (t.trim().length === 0 || has(t, /^\s*(help|hi|hello|salam|assalam|what can you do|madad)\b/) || hasAny(t, ["مدد", "السلام"])) return { kind: "help" };

  if (has(t, /\b(create|make|draft|prepare|banao|bana do)\b.*\b(purchase orders?|po|pos|order)\b/) && has(t, /\b(low|reorder|replenish|restock|kam)\b/)) {
    return { kind: "draft_purchase_orders" };
  }

  // Sales: "today's sales", "aaj kitna paisa kamaya", "kal kitni sale hui", "آج کتنی سیل ہوئی"
  const salesWords = has(t, /\b(sales?|sold|sell|bikri|revenue|kamai|kamaya|kamayi|kamaye|becha|bechi|beche|earn\w*|income)\b/) || has(t, /\bkitna paisa\b/) || hasAny(t, UR_SALES);
  const periodWords = has(t, /\b(today|aaj|aj|yesterday|kal|week|hafta|hafte|month|mahina|mahine)\b/) || PERIOD_UR.some(([w]) => t.includes(w));
  const askingAmount = has(t, /\b(how much|how many|kitna|kitni|kitne)\b/) || hasAny(t, ["کتنا", "کتنی", "کتنے"]);
  if (salesWords && (periodWords || askingAmount) && !has(t, /\bno sales?\b/) && !has(t, /\b(not sold|nahi biki|nahi bika)\b/)) {
    const ur = PERIOD_UR.find(([w]) => t.includes(w))?.[1];
    const period = has(t, /\b(yesterday|kal)\b/) ? "yesterday" : has(t, /\b(week|hafta|hafte)\b/) ? "week" : has(t, /\b(month|mahina|mahine)\b/) ? "month" : has(t, /\b(today|aaj|aj)\b/) ? "today" : (ur ?? "today");
    return { kind: "sales_summary", period };
  }

  const days = t.match(/\b(\d{1,3})\s*(days?|din)\b/);
  if (has(t, /\b(dead stock|no sales?|not sold|unsold|slow[- ]moving|nahi biki|nahi bika)\b/)) {
    return { kind: "dead_stock", days: days ? Math.min(Math.max(Number(days[1]), 7), 365) : 90 };
  }

  // One customer's balance: "Ahmed ka kitna udhaar hai", "how much does Ahmed owe", "احمد کا ادھار"
  const name = customerName(input);
  if (name) return { kind: "customer_balance", name };

  if (has(t, /\b(overdue|late|purana|purane|30 din)\b/) && (has(t, /\b(udhaar|udhar|owe[sd]?|balance|baqi|baaki|payment|customers?)\b/) || hasAny(t, UR_OWE))) return { kind: "overdue_customers" };
  if (has(t, /\b(udhaar|udhar|receivables?|owe[sd]?|owing|outstanding|baqaya|baqi|baaki|credit)\b/) || has(t, /\b(paise|paisay) (dene|lene)\b/) || hasAny(t, UR_OWE)) return { kind: "who_owes" };

  if (has(t, /\b(replenish\w*|reorder|re-order|restock|need(s)? (to be )?order)/)) return { kind: "replenishment" };
  if (has(t, /\b(running (low|out)|low stock|kam stock|stock kam|khatam|finish\w*|out of stock|sold out|run out)\b/) || hasAny(t, UR_LOW)) return { kind: "running_low" };

  if (has(t, /\bsupplier\b/) && has(t, /\b(lowest|cheapest|best|kam|sasta)\b/)) return { kind: "lowest_supplier_price", text: input };
  if (has(t, /\b(cheapest|sasta|sasti|lowest price|budget)\b/)) return { kind: "cheapest_alternative", text: input };
  if (has(t, /\b(in stock|available|availability|stock (of|for)|kitna stock|how many|mojood|mojud|hai kya)\b/) && !has(t, /\b(fit|fits|compatible|for (a|my) )\b/)) {
    return { kind: "stock_check", text: input };
  }
  return { kind: "compatibility", text: input };
}

/** Example questions. Submitted in English (what `classify` understands); translate them only for display. Everyday questions first. */
export const ASSISTANT_EXAMPLES = [
  msg("How much did I sell today?"),
  msg("Who owes me money?"),
  msg("What is running low?"),
  msg("How much did I sell yesterday?"),
  msg("Which clutch plates fit Honda CG125?"),
  msg("Is brake pad for Suzuki Mehran in stock?"),
  msg("Which products have had no sales for 90 days?"),
  msg("Which supplier offered the lowest recorded purchase price for air filter?"),
  msg("Draft purchase orders for low stock items"),
];
