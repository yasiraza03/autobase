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
  | { kind: "draft_purchase_orders" }
  | { kind: "dead_stock"; days: number }
  | { kind: "overdue_customers" }
  | { kind: "cheapest_alternative"; text: string }
  | { kind: "lowest_supplier_price"; text: string }
  | { kind: "stock_check"; text: string }
  | { kind: "compatibility"; text: string }
  | { kind: "help" };

const has = (t: string, re: RegExp) => re.test(t);

export function classify(input: string): Intent {
  const t = ` ${input.toLowerCase().replace(/\s+/g, " ").trim()} `;
  if (t.trim().length === 0 || has(t, /^\s*(help|hi|hello|salam|assalam|what can you do)\b/)) return { kind: "help" };

  if (has(t, /\b(create|make|draft|prepare|banao|bana do)\b.*\b(purchase orders?|po|pos|order)\b/) && has(t, /\b(low|reorder|replenish|restock|kam)\b/)) {
    return { kind: "draft_purchase_orders" };
  }
  if (has(t, /\b(sales?|sold|bikri|revenue|kamai|sell)\b/) && has(t, /\b(today|aaj|yesterday|kal|week|hafta|month|mahina)\b/) && !has(t, /\bno sales?\b/)) {
    const period = has(t, /\b(yesterday|kal)\b/) ? "yesterday" : has(t, /\b(week|hafta)\b/) ? "week" : has(t, /\b(month|mahina)\b/) ? "month" : "today";
    return { kind: "sales_summary", period };
  }
  const days = t.match(/\b(\d{1,3})\s*(days?|din)\b/);
  if (has(t, /\b(dead stock|no sales?|not sold|unsold|slow[- ]moving|nahi biki|nahi bika)\b/)) {
    return { kind: "dead_stock", days: days ? Math.min(Math.max(Number(days[1]), 7), 365) : 90 };
  }
  if (has(t, /\b(replenish\w*|reorder|re-order|low stock|restock|running low|kam stock|need(s)? (to be )?order)/)) return { kind: "replenishment" };
  if (has(t, /\b(overdue|udhaar|udhar|receivables?|owe[sd]?|outstanding|baqaya)\b/)) return { kind: "overdue_customers" };
  if (has(t, /\bsupplier\b/) && has(t, /\b(lowest|cheapest|best|kam|sasta)\b/)) return { kind: "lowest_supplier_price", text: input };
  if (has(t, /\b(cheapest|sasta|sasti|lowest price|budget)\b/)) return { kind: "cheapest_alternative", text: input };
  if (has(t, /\b(in stock|available|availability|stock (of|for)|kitna stock|how many|mojood|mojud)\b/) && !has(t, /\b(fit|fits|compatible|for (a|my) )\b/)) {
    return { kind: "stock_check", text: input };
  }
  return { kind: "compatibility", text: input };
}

/** Example questions. Submitted in English (what `classify` understands); translate them only for display. */
export const ASSISTANT_EXAMPLES = [
  msg("Which clutch plates fit Honda CG125?"),
  msg("Show compatible products for Toyota Corolla 2015"),
  msg("Is brake pad for Suzuki Mehran in stock?"),
  msg("What is my cheapest verified alternative for CD70 chain sprocket kit?"),
  msg("Which products have had no sales for 90 days?"),
  msg("Which products need replenishment?"),
  msg("Which supplier offered the lowest recorded purchase price for air filter?"),
  msg("What were today's sales?"),
  msg("Draft purchase orders for low stock items"),
];
