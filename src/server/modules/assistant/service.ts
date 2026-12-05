import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { rowsOf, type Executor, type Tx } from "@/db/client";
import { assistantActions, assistantMessages, assistantSessions, warehouses } from "@/db/schema";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { formatMoney, toMinor } from "@/lib/money";
import { addDays, localDateString, rangeToInstants } from "@/lib/dates";
import { msg } from "@/i18n/msg";
import { translator, type T } from "@/i18n/translate";
import { audit } from "@/server/audit";
import { can, type ServiceContext } from "@/server/authz";
import type { Permission } from "@/server/permissions";
import { compatibilityForVehicle, extractYear, loadModelIndex, matchVehicles, searchParts, searchProducts, stripVehicleAndYear } from "../catalog/search";
import { createPurchaseOrder } from "../purchasing/service";
import { customersByName, deadStock, receivablesAgeingSafe, replenishment, runningLow, salesKpis } from "./queries";
import { formatRupees } from "@/lib/money";
import { whatsappHref } from "@/lib/phone";
import { ASSISTANT_EXAMPLES, classify, type Intent } from "./intents";

export type AssistantBlock =
  | { type: "table"; columns: string[]; rows: (string | number | null)[][]; links?: (string | null)[] }
  | { type: "list"; items: { label: string; href?: string; meta?: string; badge?: string; tone?: "success" | "warning" | "danger" | "neutral" }[] }
  | { type: "suggestions"; items: string[] };

export type AssistantReply = {
  text: string;
  intent: Intent["kind"];
  blocks: AssistantBlock[];
  action?: { id: string; kind: string; summary: string; status: string };
};

const TIER_LABEL: Record<string, string> = {
  same_part_number: msg("Same part number"),
  verified_fit: msg("Verified fit"),
  conditional: msg("Conditional fit"),
  unverified: msg("Unverified — check before selling"),
  disputed: msg("Disputed"),
};

const FITMENT_STATUS_LABEL: Record<string, string> = {
  verified: msg("Verified"),
  reviewed: msg("Reviewed"),
  unverified: msg("Unverified"),
  disputed: msg("Disputed"),
  rejected: msg("Rejected"),
};

const SALES_NONE = {
  today: msg("No sales recorded today."),
  yesterday: msg("No sales recorded yesterday."),
  week: msg("No sales recorded in the last 7 days."),
  month: msg("No sales recorded this month."),
} as const;

const SALES_SOME = {
  today: msg("Today you sold {amount} ({n} bills)."),
  yesterday: msg("Yesterday you sold {amount} ({n} bills)."),
  week: msg("In the last 7 days you sold {amount} ({n} bills)."),
  month: msg("This month you sold {amount} ({n} bills)."),
} as const;

function need(ctx: ServiceContext, p: Permission) {
  if (!can(ctx, p)) throw new ForbiddenError(msg("Your role doesn't have access to that information."));
}

/**
 * Answer a question. Replies are written in the asker's language (`t`) when they are generated,
 * because they are stored with the conversation. Suggestions stay as English questions (that is
 * what the classifier understands) and are translated only for display.
 */
export async function answer(tx: Tx, ctx: ServiceContext, sessionId: string, question: string, t: T = translator("en")): Promise<AssistantReply> {
  const intent = classify(question);
  const cur = ctx.tenant.currency;
  switch (intent.kind) {
    case "help":
      return { intent: intent.kind, text: t("Ask me about your sales, who owes you, what is running low, or which part fits a vehicle. You can type or speak, in Urdu or English. I only use what's recorded in your shop and never guess."), blocks: [{ type: "suggestions", items: ASSISTANT_EXAMPLES }] };

    case "who_owes": {
      need(ctx, "customers.view");
      const rows = await receivablesAgeingSafe(tx, ctx);
      if (!rows.length) return { intent: intent.kind, text: t("Nobody owes you money right now."), blocks: [] };
      const total = rows.reduce((s, r) => s + toMinor(r.balance), BigInt(0));
      return {
        intent: intent.kind,
        text: rows.length === 1 ? t("1 person owes you {amount}.", { amount: formatRupees(total, cur) }) : t("{n} people owe you {amount} in total.", { n: rows.length, amount: formatRupees(total, cur) }),
        blocks: [
          {
            type: "table",
            columns: [t("Customer"), t("Phone"), t("Owes you"), t("Unpaid for 30+ days")],
            rows: rows.slice(0, 50).map((r) => [r.name, r.phone ?? "—", formatRupees(r.balance, cur), toMinor(r.d31_60) + toMinor(r.d61_90) + toMinor(r.d90_plus) > BigInt(0) ? formatRupees(toMinor(r.d31_60) + toMinor(r.d61_90) + toMinor(r.d90_plus), cur) : "—"]),
            links: rows.slice(0, 50).map((r) => `/customers/${r.party_id}`),
          },
        ],
      };
    }

    case "customer_balance": {
      need(ctx, "customers.view");
      const found = await customersByName(tx, ctx, intent.name);
      if (!found.length) return { intent: intent.kind, text: t("I couldn't find a customer named \"{name}\". Check the spelling, or open Customers & credit.", { name: intent.name }), blocks: [{ type: "list", items: [{ label: t("Open Customers & credit"), href: `/customers?q=${encodeURIComponent(intent.name)}` }] }] };
      if (found.length > 1 && found[0].name.toLowerCase() !== intent.name.toLowerCase()) {
        return {
          intent: intent.kind,
          text: t("I found {n} customers with that name. Which one?", { n: found.length }),
          blocks: [{ type: "list", items: found.map((c) => ({ label: c.name, href: `/customers/${c.id}`, meta: c.phone ?? undefined, badge: Number(c.balance) > 0 ? t("owes {amount}", { amount: formatRupees(c.balance, cur) }) : undefined, tone: Number(c.balance) > 0 ? ("warning" as const) : undefined })) }],
        };
      }
      const c = found[0];
      const bal = toMinor(c.balance);
      const reminder = bal > BigInt(0) ? whatsappHref(c.phone, t("Assalam o Alaikum {name}, a reminder from {shop}: {amount} is due on your account. Thank you.", { name: c.name, shop: ctx.tenant.name, amount: formatRupees(c.balance, cur) })) : null;
      return {
        intent: intent.kind,
        text: bal > BigInt(0) ? t("{name} owes you {amount}.", { name: c.name, amount: formatRupees(c.balance, cur) }) : bal < BigInt(0) ? t("{name} has {amount} extra with you (they paid in advance).", { name: c.name, amount: formatRupees(-bal, cur) }) : t("{name} doesn't owe you anything.", { name: c.name }),
        blocks: [{ type: "list", items: [{ label: t("Open {name}'s account", { name: c.name }), href: `/customers/${c.id}` }, ...(reminder ? [{ label: t("Send a reminder on WhatsApp"), href: reminder }] : [])] }],
      };
    }

    case "running_low": {
      need(ctx, "products.view");
      const rows = await runningLow(tx, ctx, 30);
      if (!rows.length) return { intent: intent.kind, text: t("Nothing is running low. Set a warning level on an item to be told when it's running low."), blocks: [] };
      return {
        intent: intent.kind,
        text: rows.length === 1 ? t("1 item is running low or finished.") : t("{n} items are running low or finished.", { n: rows.length }),
        blocks: [
          { type: "list", items: rows.map((r) => ({ label: r.name, href: `/products/${r.product_id}`, badge: r.on_hand <= 0 ? t("Finished") : t("{n} left", { n: r.on_hand }), tone: (r.on_hand <= 0 ? "danger" : "warning") as "danger" | "warning", meta: r.sold_30d ? t("{n} sold in 30 days", { n: r.sold_30d }) : undefined })) },
          ...(can(ctx, "purchases.manage") ? [{ type: "suggestions" as const, items: [msg("Draft purchase orders for low stock items")] }] : []),
        ],
      };
    }

    case "sales_summary": {
      need(ctx, "dashboard.view");
      const today = localDateString(new Date(), ctx.tenant.timezone);
      const ranges = {
        today: { from: today, to: today },
        yesterday: { from: addDays(today, -1), to: addDays(today, -1) },
        week: { from: addDays(today, -6), to: today },
        month: { from: today.slice(0, 8) + "01", to: today },
      } as const;
      const r = ranges[intent.period];
      const { start, end } = rangeToInstants(r, ctx.tenant.timezone);
      const k = await salesKpis(tx, ctx, { start, end, tz: ctx.tenant.timezone });
      const showProfit = can(ctx, "reports.financial") || can(ctx, "products.view_cost");
      return {
        intent: intent.kind,
        text: k.sale_count === 0 ? t(SALES_NONE[intent.period]) : t(SALES_SOME[intent.period], { n: k.sale_count, amount: formatRupees(k.net_sales, cur) }),
        blocks: [
          {
            type: "table",
            columns: [t("Metric"), t("Value")],
            rows: [
              [t("Sales (count)"), k.sale_count],
              [t("Gross sales"), formatMoney(k.gross_sales, cur)],
              [t("Returns"), formatMoney(k.returns, cur)],
              [t("Net sales"), formatMoney(k.net_sales, cur)],
              ...(showProfit ? [[t("Gross profit"), formatMoney(k.gross_profit, cur)] as [string, string]] : []),
              [t("Money received"), formatMoney(k.money_in, cur)],
            ],
          },
        ],
      };
    }

    case "replenishment":
    case "draft_purchase_orders": {
      need(ctx, "inventory.view");
      const rows = await replenishment(tx, ctx, 50);
      if (rows.length === 0) return { intent: intent.kind, text: t("No products are at or below their minimum stock level. (Products without a minimum stock level are not checked.)"), blocks: [] };
      const blocks: AssistantBlock[] = [
        {
          type: "table",
          columns: [t("SKU"), t("Product"), t("On hand"), t("Min"), t("Suggested"), t("Default supplier")],
          rows: rows.map((r) => [r.sku, r.name, r.on_hand, r.min_stock, r.suggested, r.supplier ?? "—"]),
          links: rows.map((r) => `/products/${r.product_id}`),
        },
      ];
      if (intent.kind === "draft_purchase_orders") {
        if (!can(ctx, "purchases.manage")) {
          return { intent: intent.kind, text: t("{n} products need replenishment. Your role cannot create purchase orders.", { n: rows.length }), blocks };
        }
        const withSupplier = rows.filter((r) => r.supplier_id);
        if (withSupplier.length === 0) return { intent: intent.kind, text: t("{n} products need replenishment, but none has a default supplier set, so I can't group them into orders.", { n: rows.length }), blocks };
        const [wh] = await tx.select().from(warehouses).where(and(eq(warehouses.tenantId, ctx.tenantId), eq(warehouses.isDefault, true)));
        const groups = new Map<string, { supplier: string; items: { productId: string; qty: number; unitCost: string }[] }>();
        for (const r of withSupplier) {
          const g = groups.get(r.supplier_id!) ?? { supplier: r.supplier!, items: [] };
          g.items.push({ productId: r.product_id, qty: r.suggested, unitCost: r.cost_price });
          groups.set(r.supplier_id!, g);
        }
        const payload = { warehouseId: wh?.id, orders: [...groups.entries()].map(([supplierId, g]) => ({ supplierId, supplier: g.supplier, items: g.items })) };
        const vars = { n: groups.size, products: withSupplier.length, suppliers: [...groups.values()].map((g) => g.supplier).join(", ") };
        const summary = groups.size === 1 ? t("Create {n} draft purchase order for {products} products ({suppliers}).", vars) : t("Create {n} draft purchase orders for {products} products ({suppliers}).", vars);
        const [action] = await tx.insert(assistantActions).values({ tenantId: ctx.tenantId, sessionId, userId: ctx.userId, kind: "draft_purchase_orders", payload }).returning();
        return {
          intent: intent.kind,
          text: t("{summary} Nothing is created until you confirm. Drafts can be edited or cancelled afterwards.", { summary }),
          blocks,
          action: { id: action.id, kind: action.kind, summary, status: action.status },
        };
      }
      return { intent: intent.kind, text: t("{n} products are at or below minimum stock.", { n: rows.length }), blocks: [...blocks, { type: "suggestions", items: [msg("Draft purchase orders for low stock items")] }] };
    }

    case "dead_stock": {
      need(ctx, "inventory.view");
      const rows = await deadStock(tx, ctx, intent.days, 50);
      const showValue = can(ctx, "products.view_cost");
      const total = rows.reduce((s, r) => s + toMinor(r.value), BigInt(0));
      return {
        intent: intent.kind,
        text: rows.length
          ? showValue
            ? t("{n} products in stock have had no sales (and no new receipts) for {days} days, holding {amount} at cost.", { n: rows.length, days: intent.days, amount: formatMoney(total, cur) })
            : t("{n} products in stock have had no sales (and no new receipts) for {days} days.", { n: rows.length, days: intent.days })
          : t("Every product in stock has sold or been received in the last {days} days.", { days: intent.days }),
        blocks: rows.length
          ? [
              {
                type: "table",
                columns: [t("SKU"), t("Product"), t("On hand"), ...(showValue ? [t("Value at cost")] : []), t("Last sale")],
                rows: rows.map((r) => [r.sku, r.name, r.on_hand, ...(showValue ? [formatMoney(r.value, cur)] : []), r.last_sale_at ? new Date(r.last_sale_at).toISOString().slice(0, 10) : t("never")]),
                links: rows.map((r) => `/products/${r.product_id}`),
              },
            ]
          : [],
      };
    }

    case "overdue_customers": {
      need(ctx, "customers.view");
      const rows = await receivablesAgeingSafe(tx, ctx);
      const overdue = rows.filter((r) => toMinor(r.d31_60) + toMinor(r.d61_90) + toMinor(r.d90_plus) > BigInt(0));
      return {
        intent: intent.kind,
        text: overdue.length ? t("{n} customers have balances older than 30 days.", { n: overdue.length }) : rows.length ? t("Customers owe money, but nothing is older than 30 days.") : t("No customer has an outstanding balance."),
        blocks: overdue.length
          ? [
              {
                type: "table",
                columns: [t("Customer"), t("Phone"), t("Balance"), "31–60", "61–90", "90+"],
                rows: overdue.map((r) => [r.name, r.phone ?? "—", formatMoney(r.balance, cur), formatMoney(r.d31_60, cur), formatMoney(r.d61_90, cur), formatMoney(r.d90_plus, cur)]),
                links: overdue.map((r) => `/customers/${r.party_id}`),
              },
            ]
          : [],
      };
    }

    case "lowest_supplier_price": {
      need(ctx, "products.view_cost");
      const term = intent.text.replace(/\b(which|supplier|offered|offers|the|lowest|cheapest|best|recorded|purchase|price|for|of|kam|sasta|what|is)\b/gi, " ").replace(/\s+/g, " ").trim();
      const prods = await searchProducts(tx, ctx, term, 10);
      const parts = prods.length ? [] : await searchParts(tx, term, 3);
      const productIds = prods.map((p) => p.id);
      const partIds = parts.map((p) => p.id);
      if (!productIds.length && !partIds.length) return { intent: intent.kind, text: t("I couldn't find a product matching \"{term}\".", { term }), blocks: [] };
      const rows = rowsOf<{ supplier: string; supplier_id: string; sku: string; name: string; unit_cost: string; received_at: string }>(
        await tx.execute(sql`
          select distinct on (s.id, p.id) s.name as supplier, s.id as supplier_id, p.sku, p.name, gri.unit_cost, gr.received_at
          from goods_receipt_items gri join goods_receipts gr on gr.id = gri.goods_receipt_id
          join suppliers s on s.id = gr.supplier_id join products p on p.id = gri.product_id
          where gri.tenant_id = ${ctx.tenantId}
            and (${productIds.length ? sql`p.id::text = any(string_to_array(${productIds.join(",")}, ','))` : sql`false`}
              or ${partIds.length ? sql`p.part_id::text = any(string_to_array(${partIds.join(",")}, ','))` : sql`false`})
          order by s.id, p.id, gri.unit_cost asc`),
      ).sort((a, b) => (toMinor(a.unit_cost) < toMinor(b.unit_cost) ? -1 : 1));
      if (!rows.length) return { intent: intent.kind, text: t("No purchase receipts are recorded yet for \"{term}\".", { term }), blocks: [] };
      const best = rows[0];
      return {
        intent: intent.kind,
        text: t("Lowest recorded purchase price: {amount} from {supplier} ({sku}, received {date}).", { amount: formatMoney(best.unit_cost, cur), supplier: best.supplier, sku: best.sku, date: best.received_at.slice(0, 10) }),
        blocks: [
          {
            type: "table",
            columns: [t("Supplier"), t("SKU"), t("Product"), t("Lowest unit cost"), t("Received")],
            rows: rows.slice(0, 15).map((r) => [r.supplier, r.sku, r.name, formatMoney(r.unit_cost, cur), r.received_at.slice(0, 10)]),
            links: rows.slice(0, 15).map((r) => `/suppliers/${r.supplier_id}`),
          },
        ],
      };
    }

    case "stock_check": {
      need(ctx, "inventory.view");
      const term = intent.text.replace(/\b(is|are|in stock|available|availability|stock|of|for|kitna|how many|do we have|mojood|mojud|\?)\b/gi, " ").replace(/\s+/g, " ").trim();
      const index = await loadModelIndex(tx);
      const vehicle = matchVehicles(term, index)[0];
      if (vehicle) return compatibilityReply(tx, ctx, t, term, intent.kind, true);
      const prods = await searchProducts(tx, ctx, term, 15);
      if (!prods.length) return compatibilityReply(tx, ctx, t, term, intent.kind, true);
      return {
        intent: intent.kind,
        text: t("{n} of {total} matching products are in stock.", { n: prods.filter((p) => p.on_hand > 0).length, total: prods.length }),
        blocks: [
          {
            type: "list",
            items: prods.map((p) => ({ label: `${p.sku} — ${p.name}`, href: `/products/${p.id}`, meta: `${p.brand ?? t("No brand")} · ${formatMoney(p.retail_price, cur)}`, badge: t("{n} on hand", { n: p.on_hand }), tone: p.on_hand > 0 ? "success" : "danger" })),
          },
        ],
      };
    }

    case "cheapest_alternative":
      return compatibilityReply(tx, ctx, t, intent.text.replace(/\b(cheapest|sasta|sasti|lowest price|budget|verified|alternative|what is|my)\b/gi, " "), intent.kind, false, true);

    case "compatibility":
      return compatibilityReply(tx, ctx, t, intent.text, intent.kind);
  }
}

async function compatibilityReply(tx: Tx, ctx: ServiceContext, t: T, text: string, kind: Intent["kind"], inStockOnly = false, cheapestVerified = false): Promise<AssistantReply> {
  need(ctx, "catalog.view");
  const cur = ctx.tenant.currency;
  const index = await loadModelIndex(tx);
  const vehicle = matchVehicles(text, index)[0];
  const year = extractYear(text);
  const phrase = stripVehicleAndYear(text, vehicle, index);
  const parts = phrase.length >= 2 ? await searchParts(tx, phrase, 5) : [];
  if (!vehicle) {
    const prods = phrase.length >= 2 ? await searchProducts(tx, ctx, phrase, 8) : [];
    if (!parts.length && !prods.length) {
      return { intent: kind, text: t("I couldn't identify a vehicle or part in that question. Try naming the make, model and part, e.g. “Honda CG125 clutch plate”."), blocks: [{ type: "suggestions", items: ASSISTANT_EXAMPLES.slice(0, 4) }] };
    }
    return {
      intent: kind,
      text: t("I didn't recognise a vehicle, so here are matching parts and products. Add the make and model to check compatibility."),
      blocks: [
        ...(parts.length ? [{ type: "list" as const, items: parts.map((p) => ({ label: p.name, href: `/parts/${p.id}`, meta: p.category ?? undefined, badge: p.is_safety_critical ? t("Safety-critical") : undefined, tone: "warning" as const })) }] : []),
        ...(prods.length ? [{ type: "list" as const, items: prods.map((p) => ({ label: `${p.sku} — ${p.name}`, href: `/products/${p.id}`, badge: t("{n} on hand", { n: p.on_hand }), tone: (p.on_hand > 0 ? "success" : "danger") as "success" | "danger" })) }] : []),
      ],
    };
  }
  const partIds = parts.filter((p) => p.score >= 0.3).map((p) => p.id);
  const vehicleName = `${vehicle.manufacturer} ${vehicle.model}`;
  if (phrase.length >= 2 && partIds.length === 0) {
    return { intent: kind, text: t("I recognised {vehicle}, but not the part \"{part}\". Try a different name or browse the vehicle's parts.", { vehicle: vehicleName, part: phrase }), blocks: [{ type: "list", items: [{ label: t("Browse all parts for {vehicle}", { vehicle: vehicleName }), href: `/parts?model=${vehicle.modelId}` }] }] };
  }
  const results = await compatibilityForVehicle(tx, ctx, { modelId: vehicle.modelId, year, partIds: partIds.length ? partIds : undefined });
  const vehicleLabel = `${vehicleName}${year ? ` (${year})` : ""}`;
  if (!results.length) {
    return {
      intent: kind,
      text: phrase
        ? t("No compatibility records exist yet for \"{part}\" on {vehicle}. I won't guess — add a mapping with evidence once it's confirmed.", { part: phrase, vehicle: vehicleLabel })
        : t("No compatibility records exist yet for {vehicle}. I won't guess — add a mapping with evidence once it's confirmed.", { vehicle: vehicleLabel }),
      blocks: [{ type: "list", items: [{ label: t("Add a compatibility record"), href: `/parts/fitment/new?model=${vehicle.modelId}` }] }],
    };
  }
  type Row = { label: string; href: string; meta: string; badge: string; tone: "success" | "warning" | "danger" | "neutral"; price: bigint; tier: string; onHand: number };
  const status = (s: string) => (FITMENT_STATUS_LABEL[s] ? t(FITMENT_STATUS_LABEL[s]) : s);
  const rows: Row[] = [];
  const noProduct: string[] = [];
  for (const f of results) {
    if (f.products.length === 0) noProduct.push(`${f.partName} (${status(f.status)})`);
    for (const p of f.products) {
      if (inStockOnly && p.onHand <= 0) continue;
      rows.push({
        label: `${p.sku} — ${p.name}`,
        href: `/products/${p.id}`,
        meta: `${f.partName} · ${TIER_LABEL[p.tier] ? t(TIER_LABEL[p.tier]) : p.tier} · ${formatMoney(p.retailPrice, cur)} · ${t("{n} on hand", { n: p.onHand })}`,
        badge: status(f.status),
        tone: p.tier === "same_part_number" || p.tier === "verified_fit" ? "success" : p.tier === "disputed" ? "danger" : "warning",
        price: toMinor(p.retailPrice),
        tier: p.tier,
        onHand: p.onHand,
      });
    }
  }
  let filtered = rows;
  let message: string;
  if (cheapestVerified) {
    filtered = rows.filter((r) => (r.tier === "verified_fit" || r.tier === "same_part_number") && r.onHand > 0).sort((a, b) => (a.price < b.price ? -1 : 1));
    message = filtered.length
      ? t("Cheapest verified in-stock option for {vehicle}: {product} at {amount}.", { vehicle: vehicleLabel, product: filtered[0].label, amount: formatMoney(filtered[0].price, cur) })
      : phrase
        ? t("There is no verified, in-stock product for {vehicle} ({part}). Unverified options are not suggested as alternatives.", { vehicle: vehicleLabel, part: phrase })
        : t("There is no verified, in-stock product for {vehicle}. Unverified options are not suggested as alternatives.", { vehicle: vehicleLabel });
  } else {
    const verified = results.filter((r) => r.status === "verified").length;
    const recVars = { n: results.length, vehicle: vehicleLabel, verified, unverified: results.length - verified };
    const records = results.length === 1
      ? t("{n} compatibility record for {vehicle}: {verified} verified, {unverified} not yet verified.", recVars)
      : t("{n} compatibility records for {vehicle}: {verified} verified, {unverified} not yet verified.", recVars);
    const n = filtered.length;
    const products = inStockOnly
      ? n === 1 ? t("{n} matching product in stock.", { n }) : t("{n} matching products in stock.", { n })
      : n === 1 ? t("{n} matching product.", { n }) : t("{n} matching products.", { n });
    message = `${records} ${products}`;
  }
  const blocks: AssistantBlock[] = [];
  if (filtered.length) blocks.push({ type: "list", items: filtered.slice(0, 25).map(({ label, href, meta, badge, tone }) => ({ label, href, meta, badge, tone })) });
  if (!cheapestVerified && noProduct.length) blocks.push({ type: "list", items: noProduct.slice(0, 10).map((n) => ({ label: t("No product linked: {part}", { part: n }), tone: "neutral" as const })) });
  blocks.push({ type: "list", items: [{ label: t("Open full compatibility view for {vehicle}", { vehicle: vehicleLabel }), href: `/parts?model=${vehicle.modelId}${year ? `&year=${year}` : ""}` }] });
  return { intent: kind, text: message, blocks };
}

/* ------------------------------------------------------------------ */
/* Sessions & actions                                                  */
/* ------------------------------------------------------------------ */

export async function getOrCreateSession(tx: Tx, ctx: ServiceContext, fresh = false) {
  if (!fresh) {
    const [s] = await tx
      .select()
      .from(assistantSessions)
      .where(and(eq(assistantSessions.tenantId, ctx.tenantId), eq(assistantSessions.userId, ctx.userId)))
      .orderBy(desc(assistantSessions.createdAt))
      .limit(1);
    if (s) return s;
  }
  const [s] = await tx.insert(assistantSessions).values({ tenantId: ctx.tenantId, userId: ctx.userId }).returning();
  return s;
}

export async function ask(tx: Tx, ctx: ServiceContext, question: string, t: T = translator("en")) {
  if (!can(ctx, "assistant.use")) throw new ForbiddenError();
  const q = question.trim();
  if (q.length < 2 || q.length > 500) throw new ValidationError(msg("Ask a question between 2 and 500 characters."));
  const session = await getOrCreateSession(tx, ctx);
  await tx.insert(assistantMessages).values({ tenantId: ctx.tenantId, sessionId: session.id, role: "user", content: q });
  let reply: AssistantReply;
  try {
    reply = await answer(tx, ctx, session.id, q, t);
  } catch (err) {
    if (err instanceof ForbiddenError) reply = { intent: "help", text: t(err.template, err.params), blocks: [] };
    else throw err;
  }
  await tx.insert(assistantMessages).values({ tenantId: ctx.tenantId, sessionId: session.id, role: "assistant", content: reply.text, intent: reply.intent, payload: reply });
  if (!session.title) await tx.update(assistantSessions).set({ title: q.slice(0, 80) }).where(eq(assistantSessions.id, session.id));
  return reply;
}

export async function history(tx: Executor, ctx: ServiceContext) {
  const [s] = await tx
    .select()
    .from(assistantSessions)
    .where(and(eq(assistantSessions.tenantId, ctx.tenantId), eq(assistantSessions.userId, ctx.userId)))
    .orderBy(desc(assistantSessions.createdAt))
    .limit(1);
  if (!s) return [];
  const msgs = await tx.select().from(assistantMessages).where(eq(assistantMessages.sessionId, s.id)).orderBy(asc(assistantMessages.createdAt)).limit(200);
  const actions = await tx.select().from(assistantActions).where(eq(assistantActions.sessionId, s.id));
  const statusById = new Map(actions.map((a) => [a.id, a.status]));
  return msgs.map((m) => {
    const payload = m.payload as AssistantReply | null;
    if (payload?.action) payload.action.status = statusById.get(payload.action.id) ?? payload.action.status;
    return { id: m.id, role: m.role, content: m.content, payload };
  });
}

type DraftPayload = { warehouseId?: string; orders: { supplierId: string; supplier: string; items: { productId: string; qty: number; unitCost: string }[] }[] };

/** Execute a proposed assistant action after explicit user confirmation. */
export async function decideAction(tx: Tx, ctx: ServiceContext, actionId: string, decision: "confirm" | "reject", t: T = translator("en")) {
  const [a] = await tx
    .select()
    .from(assistantActions)
    .where(and(eq(assistantActions.tenantId, ctx.tenantId), eq(assistantActions.id, actionId), eq(assistantActions.userId, ctx.userId)))
    .for("update");
  if (!a) throw new NotFoundError(msg("Action not found."));
  if (a.status !== "proposed") throw new ConflictError(a.status === "confirmed" ? msg("This action was already confirmed.") : a.status === "rejected" ? msg("This action was already dismissed.") : msg("This action was already handled."));
  if (decision === "reject") {
    await tx.update(assistantActions).set({ status: "rejected", decidedAt: new Date() }).where(eq(assistantActions.id, a.id));
    return { status: "rejected" as const, created: [] as { id: string; number: string }[] };
  }
  if (a.kind !== "draft_purchase_orders") throw new ValidationError(msg("Unsupported action."));
  const payload = a.payload as DraftPayload;
  if (!payload.warehouseId) throw new ConflictError(msg("No default warehouse is configured."));
  const created: { id: string; number: string }[] = [];
  for (const o of payload.orders) {
    const po = await createPurchaseOrder(tx, ctx, { supplierId: o.supplierId, warehouseId: payload.warehouseId, status: "draft", notes: t("Drafted from Parts Assistant replenishment"), items: o.items });
    created.push({ id: po.id, number: po.number });
  }
  await tx.update(assistantActions).set({ status: "confirmed", decidedAt: new Date(), result: { created } }).where(eq(assistantActions.id, a.id));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "assistant.action_confirmed", entityType: "assistant_action", entityId: a.id, summary: `${created.length} draft POs` });
  return { status: "confirmed" as const, created };
}
