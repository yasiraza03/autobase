import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { rowsOf, type Executor, type Tx } from "@/db/client";
import { assistantActions, assistantMessages, assistantSessions, warehouses } from "@/db/schema";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { formatMoney, toMinor } from "@/lib/money";
import { addDays, localDateString, rangeToInstants } from "@/lib/dates";
import { audit } from "@/server/audit";
import { can, type ServiceContext } from "@/server/authz";
import type { Permission } from "@/server/permissions";
import { compatibilityForVehicle, extractYear, loadModelIndex, matchVehicles, searchParts, searchProducts, stripVehicleAndYear, MATCH_TIER_LABEL } from "../catalog/search";
import { createPurchaseOrder } from "../purchasing/service";
import { deadStock, receivablesAgeingSafe, replenishment, salesKpis } from "./queries";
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

function need(ctx: ServiceContext, p: Permission) {
  if (!can(ctx, p)) throw new ForbiddenError("Your role doesn't have access to that information.");
}

export async function answer(tx: Tx, ctx: ServiceContext, sessionId: string, question: string): Promise<AssistantReply> {
  const intent = classify(question);
  const cur = ctx.tenant.currency;
  switch (intent.kind) {
    case "help":
      return { intent: intent.kind, text: "I can look up compatible parts, stock, prices, slow movers, replenishment and sales. I only use your recorded data and never guess compatibility.", blocks: [{ type: "suggestions", items: ASSISTANT_EXAMPLES }] };

    case "sales_summary": {
      need(ctx, "dashboard.view");
      const today = localDateString(new Date(), ctx.tenant.timezone);
      const ranges = {
        today: { from: today, to: today, label: "today" },
        yesterday: { from: addDays(today, -1), to: addDays(today, -1), label: "yesterday" },
        week: { from: addDays(today, -6), to: today, label: "in the last 7 days" },
        month: { from: today.slice(0, 8) + "01", to: today, label: "this month" },
      } as const;
      const r = ranges[intent.period];
      const { start, end } = rangeToInstants(r, ctx.tenant.timezone);
      const k = await salesKpis(tx, ctx, { start, end, tz: ctx.tenant.timezone });
      const showProfit = can(ctx, "reports.financial") || can(ctx, "products.view_cost");
      return {
        intent: intent.kind,
        text: k.sale_count === 0 ? `No sales recorded ${r.label}.` : `${k.sale_count} sales ${r.label}, net ${formatMoney(k.net_sales, cur)}.`,
        blocks: [
          {
            type: "table",
            columns: ["Metric", "Value"],
            rows: [
              ["Sales (count)", k.sale_count],
              ["Gross sales", formatMoney(k.gross_sales, cur)],
              ["Returns", formatMoney(k.returns, cur)],
              ["Net sales", formatMoney(k.net_sales, cur)],
              ...(showProfit ? [["Gross profit", formatMoney(k.gross_profit, cur)] as [string, string]] : []),
              ["Money received", formatMoney(k.money_in, cur)],
            ],
          },
        ],
      };
    }

    case "replenishment":
    case "draft_purchase_orders": {
      need(ctx, "inventory.view");
      const rows = await replenishment(tx, ctx, 50);
      if (rows.length === 0) return { intent: intent.kind, text: "No products are at or below their minimum stock level. (Products without a minimum stock level are not checked.)", blocks: [] };
      const blocks: AssistantBlock[] = [
        {
          type: "table",
          columns: ["SKU", "Product", "On hand", "Min", "Suggested", "Default supplier"],
          rows: rows.map((r) => [r.sku, r.name, r.on_hand, r.min_stock, r.suggested, r.supplier ?? "—"]),
          links: rows.map((r) => `/products/${r.product_id}`),
        },
      ];
      if (intent.kind === "draft_purchase_orders") {
        if (!can(ctx, "purchases.manage")) {
          return { intent: intent.kind, text: `${rows.length} products need replenishment. Your role cannot create purchase orders.`, blocks };
        }
        const withSupplier = rows.filter((r) => r.supplier_id);
        if (withSupplier.length === 0) return { intent: intent.kind, text: `${rows.length} products need replenishment, but none has a default supplier set, so I can't group them into orders.`, blocks };
        const [wh] = await tx.select().from(warehouses).where(and(eq(warehouses.tenantId, ctx.tenantId), eq(warehouses.isDefault, true)));
        const groups = new Map<string, { supplier: string; items: { productId: string; qty: number; unitCost: string }[] }>();
        for (const r of withSupplier) {
          const g = groups.get(r.supplier_id!) ?? { supplier: r.supplier!, items: [] };
          g.items.push({ productId: r.product_id, qty: r.suggested, unitCost: r.cost_price });
          groups.set(r.supplier_id!, g);
        }
        const payload = { warehouseId: wh?.id, orders: [...groups.entries()].map(([supplierId, g]) => ({ supplierId, supplier: g.supplier, items: g.items })) };
        const summary = `Create ${groups.size} draft purchase order${groups.size === 1 ? "" : "s"} for ${withSupplier.length} products (${[...groups.values()].map((g) => g.supplier).join(", ")}).`;
        const [action] = await tx.insert(assistantActions).values({ tenantId: ctx.tenantId, sessionId, userId: ctx.userId, kind: "draft_purchase_orders", payload }).returning();
        return {
          intent: intent.kind,
          text: `${summary} Nothing is created until you confirm. Drafts can be edited or cancelled afterwards.`,
          blocks,
          action: { id: action.id, kind: action.kind, summary, status: action.status },
        };
      }
      return { intent: intent.kind, text: `${rows.length} products are at or below minimum stock.`, blocks: [...blocks, { type: "suggestions", items: ["Draft purchase orders for low stock items"] }] };
    }

    case "dead_stock": {
      need(ctx, "inventory.view");
      const rows = await deadStock(tx, ctx, intent.days, 50);
      const showValue = can(ctx, "products.view_cost");
      const total = rows.reduce((s, r) => s + toMinor(r.value), BigInt(0));
      return {
        intent: intent.kind,
        text: rows.length
          ? `${rows.length} products in stock have had no sales (and no new receipts) for ${intent.days} days${showValue ? `, holding ${formatMoney(total, cur)} at cost` : ""}.`
          : `Every product in stock has sold or been received in the last ${intent.days} days.`,
        blocks: rows.length
          ? [
              {
                type: "table",
                columns: ["SKU", "Product", "On hand", ...(showValue ? ["Value at cost"] : []), "Last sale"],
                rows: rows.map((r) => [r.sku, r.name, r.on_hand, ...(showValue ? [formatMoney(r.value, cur)] : []), r.last_sale_at ? new Date(r.last_sale_at).toISOString().slice(0, 10) : "never"]),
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
        text: overdue.length ? `${overdue.length} customers have balances older than 30 days.` : rows.length ? "Customers owe money, but nothing is older than 30 days." : "No customer has an outstanding balance.",
        blocks: overdue.length
          ? [
              {
                type: "table",
                columns: ["Customer", "Phone", "Balance", "31–60", "61–90", "90+"],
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
      if (!productIds.length && !partIds.length) return { intent: intent.kind, text: `I couldn't find a product matching "${term}".`, blocks: [] };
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
      if (!rows.length) return { intent: intent.kind, text: `No purchase receipts are recorded yet for "${term}".`, blocks: [] };
      const best = rows[0];
      return {
        intent: intent.kind,
        text: `Lowest recorded purchase price: ${formatMoney(best.unit_cost, cur)} from ${best.supplier} (${best.sku}, received ${best.received_at.slice(0, 10)}).`,
        blocks: [
          {
            type: "table",
            columns: ["Supplier", "SKU", "Product", "Lowest unit cost", "Received"],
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
      if (vehicle) return compatibilityReply(tx, ctx, term, intent.kind, true);
      const prods = await searchProducts(tx, ctx, term, 15);
      if (!prods.length) return compatibilityReply(tx, ctx, term, intent.kind, true);
      return {
        intent: intent.kind,
        text: `${prods.filter((p) => p.on_hand > 0).length} of ${prods.length} matching products are in stock.`,
        blocks: [
          {
            type: "list",
            items: prods.map((p) => ({ label: `${p.sku} — ${p.name}`, href: `/products/${p.id}`, meta: `${p.brand ?? "No brand"} · ${formatMoney(p.retail_price, cur)}`, badge: `${p.on_hand} on hand`, tone: p.on_hand > 0 ? "success" : "danger" })),
          },
        ],
      };
    }

    case "cheapest_alternative":
      return compatibilityReply(tx, ctx, intent.text.replace(/\b(cheapest|sasta|sasti|lowest price|budget|verified|alternative|what is|my)\b/gi, " "), intent.kind, false, true);

    case "compatibility":
      return compatibilityReply(tx, ctx, intent.text, intent.kind);
  }
}

async function compatibilityReply(tx: Tx, ctx: ServiceContext, text: string, kind: Intent["kind"], inStockOnly = false, cheapestVerified = false): Promise<AssistantReply> {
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
      return { intent: kind, text: "I couldn't identify a vehicle or part in that question. Try naming the make, model and part, e.g. “Honda CG125 clutch plate”.", blocks: [{ type: "suggestions", items: ASSISTANT_EXAMPLES.slice(0, 4) }] };
    }
    return {
      intent: kind,
      text: "I didn't recognise a vehicle, so here are matching parts and products. Add the make and model to check compatibility.",
      blocks: [
        ...(parts.length ? [{ type: "list" as const, items: parts.map((p) => ({ label: p.name, href: `/parts/${p.id}`, meta: p.category ?? undefined, badge: p.is_safety_critical ? "Safety-critical" : undefined, tone: "warning" as const })) }] : []),
        ...(prods.length ? [{ type: "list" as const, items: prods.map((p) => ({ label: `${p.sku} — ${p.name}`, href: `/products/${p.id}`, badge: `${p.on_hand} on hand`, tone: (p.on_hand > 0 ? "success" : "danger") as "success" | "danger" })) }] : []),
      ],
    };
  }
  const partIds = parts.filter((p) => p.score >= 0.3).map((p) => p.id);
  if (phrase.length >= 2 && partIds.length === 0) {
    return { intent: kind, text: `I recognised ${vehicle.manufacturer} ${vehicle.model}, but not the part "${phrase}". Try a different name or browse the vehicle's parts.`, blocks: [{ type: "list", items: [{ label: `Browse all parts for ${vehicle.manufacturer} ${vehicle.model}`, href: `/parts?model=${vehicle.modelId}` }] }] };
  }
  const results = await compatibilityForVehicle(tx, ctx, { modelId: vehicle.modelId, year, partIds: partIds.length ? partIds : undefined });
  const vehicleLabel = `${vehicle.manufacturer} ${vehicle.model}${year ? ` (${year})` : ""}`;
  if (!results.length) {
    return {
      intent: kind,
      text: `No compatibility records exist yet for ${phrase ? `"${phrase}" on ` : ""}${vehicleLabel}. I won't guess — add a mapping with evidence once it's confirmed.`,
      blocks: [{ type: "list", items: [{ label: "Add a compatibility record", href: `/parts/fitment/new?model=${vehicle.modelId}` }] }],
    };
  }
  type Row = { label: string; href: string; meta: string; badge: string; tone: "success" | "warning" | "danger" | "neutral"; price: bigint; tier: string; onHand: number };
  const rows: Row[] = [];
  const noProduct: string[] = [];
  for (const f of results) {
    if (f.products.length === 0) noProduct.push(`${f.partName} (${f.status})`);
    for (const p of f.products) {
      if (inStockOnly && p.onHand <= 0) continue;
      rows.push({
        label: `${p.sku} — ${p.name}`,
        href: `/products/${p.id}`,
        meta: `${f.partName} · ${MATCH_TIER_LABEL[p.tier]} · ${formatMoney(p.retailPrice, cur)} · ${p.onHand} on hand`,
        badge: f.status,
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
      ? `Cheapest verified in-stock option for ${vehicleLabel}: ${filtered[0].label} at ${formatMoney(filtered[0].price, cur)}.`
      : `There is no verified, in-stock product for ${vehicleLabel}${phrase ? ` (${phrase})` : ""}. Unverified options are not suggested as alternatives.`;
  } else {
    const verified = results.filter((r) => r.status === "verified").length;
    message = `${results.length} compatibility record${results.length === 1 ? "" : "s"} for ${vehicleLabel}: ${verified} verified, ${results.length - verified} not yet verified. ${filtered.length} matching product${filtered.length === 1 ? "" : "s"}${inStockOnly ? " in stock" : ""}.`;
  }
  const blocks: AssistantBlock[] = [];
  if (filtered.length) blocks.push({ type: "list", items: filtered.slice(0, 25).map(({ label, href, meta, badge, tone }) => ({ label, href, meta, badge, tone })) });
  if (!cheapestVerified && noProduct.length) blocks.push({ type: "list", items: noProduct.slice(0, 10).map((n) => ({ label: `No product linked: ${n}`, tone: "neutral" as const })) });
  blocks.push({ type: "list", items: [{ label: `Open full compatibility view for ${vehicleLabel}`, href: `/parts?model=${vehicle.modelId}${year ? `&year=${year}` : ""}` }] });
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

export async function ask(tx: Tx, ctx: ServiceContext, question: string) {
  if (!can(ctx, "assistant.use")) throw new ForbiddenError();
  const q = question.trim();
  if (q.length < 2 || q.length > 500) throw new ValidationError("Ask a question between 2 and 500 characters.");
  const session = await getOrCreateSession(tx, ctx);
  await tx.insert(assistantMessages).values({ tenantId: ctx.tenantId, sessionId: session.id, role: "user", content: q });
  let reply: AssistantReply;
  try {
    reply = await answer(tx, ctx, session.id, q);
  } catch (err) {
    if (err instanceof ForbiddenError) reply = { intent: "help", text: err.message, blocks: [] };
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
export async function decideAction(tx: Tx, ctx: ServiceContext, actionId: string, decision: "confirm" | "reject") {
  const [a] = await tx
    .select()
    .from(assistantActions)
    .where(and(eq(assistantActions.tenantId, ctx.tenantId), eq(assistantActions.id, actionId), eq(assistantActions.userId, ctx.userId)))
    .for("update");
  if (!a) throw new NotFoundError("Action not found.");
  if (a.status !== "proposed") throw new ConflictError(`This action was already ${a.status}.`);
  if (decision === "reject") {
    await tx.update(assistantActions).set({ status: "rejected", decidedAt: new Date() }).where(eq(assistantActions.id, a.id));
    return { status: "rejected" as const, created: [] as { id: string; number: string }[] };
  }
  if (a.kind !== "draft_purchase_orders") throw new ValidationError("Unsupported action.");
  const payload = a.payload as DraftPayload;
  if (!payload.warehouseId) throw new ConflictError("No default warehouse is configured.");
  const created: { id: string; number: string }[] = [];
  for (const o of payload.orders) {
    const po = await createPurchaseOrder(tx, ctx, { supplierId: o.supplierId, warehouseId: payload.warehouseId, status: "draft", notes: "Drafted from Parts Assistant replenishment", items: o.items });
    created.push({ id: po.id, number: po.number });
  }
  await tx.update(assistantActions).set({ status: "confirmed", decidedAt: new Date(), result: { created } }).where(eq(assistantActions.id, a.id));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "assistant.action_confirmed", entityType: "assistant_action", entityId: a.id, summary: `${created.length} draft POs` });
  return { status: "confirmed" as const, created };
}
