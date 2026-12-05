import "server-only";
import { and, asc, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { rowsOf, type Executor, type Tx } from "@/db/client";
import { customerPayments, customerVehicles, customers, paymentMethods, supplierPayments, suppliers, vehicleVariants } from "@/db/schema";
import { NotFoundError, ValidationError, zodFieldErrors } from "@/lib/errors";
import { msg } from "@/i18n/msg";
import { toMinor } from "@/lib/money";
import { audit } from "@/server/audit";
import { assertCan, type ServiceContext } from "@/server/authz";
import { nextNumber } from "@/server/numbering";
import { customerBalance, postCustomerEntry, postSupplierEntry, supplierBalance } from "../finance/ledger";

function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const r = schema.safeParse(input);
  if (!r.success) throw new ValidationError(undefined, zodFieldErrors(r.error.issues));
  return r.data;
}

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));
const optMoney = z
  .union([
    z.literal("").transform(() => null),
    z
      .string()
      .trim()
      .regex(/^\d{1,12}(\.\d{1,2})?$/, msg("That amount doesn't look right. Use numbers only, like 1500.")),
  ])
  .optional()
  .nullable();
const phone = z
  .string()
  .trim()
  .max(24)
  .regex(/^$|^[+\d][\d\s-]{5,22}$/, msg("That phone number doesn't look right. Example: 0300 1234567."))
  .optional()
  .nullable()
  .transform((v) => (v ? v : null));

/* ------------------------------------------------------------------ */
/* Customers                                                           */
/* ------------------------------------------------------------------ */

export const customerSchema = z.object({
  name: z.string().trim().min(2, msg("Please enter a name.")).max(120),
  phone,
  email: z
    .union([z.literal(""), z.string().trim().email(msg("That email doesn't look right."))])
    .optional()
    .nullable()
    .transform((v) => (v ? v : null)),
  address: optText(300),
  city: optText(80),
  customerType: z.enum(["retail", "wholesale", "mechanic", "workshop", "fleet"]).default("retail"),
  creditLimit: optMoney,
  paymentTermsDays: z.coerce.number().int().min(0).max(365).default(0),
  openingBalance: optMoney,
  notes: optText(1000),
});

export async function createCustomer(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "customers.manage");
  const d = parse(customerSchema, input);
  const { openingBalance, ...fields } = d;
  const [c] = await tx
    .insert(customers)
    .values({ tenantId: ctx.tenantId, ...fields })
    .returning();
  if (openingBalance && toMinor(openingBalance) > BigInt(0)) {
    await postCustomerEntry(tx, {
      tenantId: ctx.tenantId,
      customerId: c.id,
      entryType: "opening_balance",
      debit: openingBalance,
      memo: "Opening balance",
      createdBy: ctx.userId,
    });
  }
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "customer.created", entityType: "customer", entityId: c.id, summary: c.name });
  return c;
}

export async function updateCustomer(tx: Tx, ctx: ServiceContext, id: string, input: unknown) {
  assertCan(ctx, "customers.manage");
  const d = parse(customerSchema.omit({ openingBalance: true }), input);
  const [c] = await tx
    .update(customers)
    .set(d)
    .where(and(eq(customers.tenantId, ctx.tenantId), eq(customers.id, id)))
    .returning();
  if (!c) throw new NotFoundError(msg("We couldn't find this customer."));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "customer.updated", entityType: "customer", entityId: id, summary: c.name });
  return c;
}

export async function getCustomer(tx: Executor, ctx: ServiceContext, id: string) {
  const [c] = await tx.select().from(customers).where(and(eq(customers.tenantId, ctx.tenantId), eq(customers.id, id)));
  if (!c) throw new NotFoundError(msg("We couldn't find this customer."));
  const balance = await customerBalance(tx, ctx.tenantId, id);
  const vehicles = await tx.select().from(customerVehicles).where(eq(customerVehicles.customerId, id)).orderBy(asc(customerVehicles.createdAt));
  return { ...c, balance, vehicles };
}

export async function listCustomers(tx: Executor, ctx: ServiceContext, opts: { q?: string; type?: string; withBalance?: boolean; page?: number; pageSize?: number }) {
  const pageSize = opts.pageSize ?? 50;
  const page = Math.max(1, opts.page ?? 1);
  const q = opts.q?.trim();
  const rows = rowsOf<{
    id: string;
    name: string;
    phone: string | null;
    city: string | null;
    customer_type: string;
    credit_limit: string | null;
    balance: string;
    last_sale_at: string | null;
  }>(
    await tx.execute(sql`
      select c.id, c.name, c.phone, c.city, c.customer_type, c.credit_limit,
        coalesce((select sum(debit - credit) from customer_ledger_entries l where l.customer_id = c.id), 0)::numeric(14,2) as balance,
        (select max(created_at) from sales s where s.customer_id = c.id and s.status = 'completed') as last_sale_at
      from customers c
      where c.tenant_id = ${ctx.tenantId} and c.is_active
        ${q ? sql`and (c.name ilike ${"%" + q + "%"} or c.phone ilike ${"%" + q + "%"})` : sql``}
        ${opts.type ? sql`and c.customer_type = ${opts.type}` : sql``}
        ${opts.withBalance ? sql`and exists (select 1 from customer_ledger_entries l where l.customer_id = c.id group by l.customer_id having sum(debit-credit) > 0)` : sql``}
      order by ${opts.withBalance ? sql`balance desc, c.name` : sql`c.name`}
      limit ${pageSize + 1} offset ${(page - 1) * pageSize}`),
  );
  return { rows: rows.slice(0, pageSize), hasMore: rows.length > pageSize, page };
}

export async function searchCustomers(tx: Executor, ctx: ServiceContext, q: string) {
  const conds: SQL[] = [eq(customers.tenantId, ctx.tenantId), eq(customers.isActive, true)];
  if (q.trim()) conds.push(or(ilike(customers.name, `%${q.trim()}%`), ilike(customers.phone, `%${q.trim()}%`))!);
  return tx
    .select({ id: customers.id, name: customers.name, phone: customers.phone, customerType: customers.customerType, creditLimit: customers.creditLimit })
    .from(customers)
    .where(and(...conds))
    .orderBy(asc(customers.name))
    .limit(20);
}

export const customerVehicleSchema = z.object({
  description: z.string().trim().min(2, msg("Please write the vehicle, like Honda CD 70.")).max(120),
  variantId: z
    .union([z.literal("").transform(() => null), z.string().uuid()])
    .optional()
    .nullable(),
  registrationNo: optText(20),
  year: z.union([z.literal("").transform(() => null), z.coerce.number().int().min(1950).max(2100)]).optional().nullable(),
});

export async function addCustomerVehicle(tx: Tx, ctx: ServiceContext, customerId: string, input: unknown) {
  assertCan(ctx, "customers.manage");
  const d = parse(customerVehicleSchema, input);
  const [c] = await tx.select({ id: customers.id }).from(customers).where(and(eq(customers.tenantId, ctx.tenantId), eq(customers.id, customerId)));
  if (!c) throw new NotFoundError(msg("We couldn't find this customer."));
  if (d.variantId) {
    const [v] = await tx.select({ id: vehicleVariants.id }).from(vehicleVariants).where(eq(vehicleVariants.id, d.variantId));
    if (!v) throw new NotFoundError(msg("We couldn't find that vehicle model."));
  }
  await tx.insert(customerVehicles).values({ tenantId: ctx.tenantId, customerId, description: d.description, variantId: d.variantId ?? null, registrationNo: d.registrationNo, year: d.year ?? null });
}

export const paymentSchema = z.object({
  partyId: z.string().uuid(),
  methodId: z.string().uuid(msg("Please choose how the money was paid.")),
  amount: z
    .string()
    .trim()
    .transform((v) => v.replace(/,/g, ""))
    .refine((v) => /^\d{1,12}(\.\d{1,2})?$/.test(v) && toMinor(v) > BigInt(0), msg("Please enter an amount more than 0.")),
  reference: optText(80),
  notes: optText(500),
});

async function assertMethod(tx: Executor, ctx: ServiceContext, methodId: string) {
  const [m] = await tx
    .select({ id: paymentMethods.id })
    .from(paymentMethods)
    .where(and(eq(paymentMethods.tenantId, ctx.tenantId), eq(paymentMethods.id, methodId), eq(paymentMethods.isActive, true)));
  if (!m) throw new ValidationError(undefined, { methodId: [msg("That way to pay isn't available. Please pick another.")] });
}

/**
 * Record a payment received from a customer. Partial payments are normal;
 * overpayment is allowed and leaves a credit (negative) balance, shown as such.
 */
export async function recordCustomerPayment(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "customers.collect");
  const d = parse(paymentSchema, input);
  const [c] = await tx.select({ id: customers.id, name: customers.name }).from(customers).where(and(eq(customers.tenantId, ctx.tenantId), eq(customers.id, d.partyId)));
  if (!c) throw new NotFoundError(msg("We couldn't find this customer."));
  await assertMethod(tx, ctx, d.methodId);
  const number = await nextNumber(tx, ctx.tenantId, "customer_payment");
  const [p] = await tx
    .insert(customerPayments)
    .values({ tenantId: ctx.tenantId, number, customerId: c.id, methodId: d.methodId, amount: d.amount, reference: d.reference, notes: d.notes, createdBy: ctx.userId })
    .returning();
  await postCustomerEntry(tx, {
    tenantId: ctx.tenantId,
    customerId: c.id,
    entryType: "payment",
    credit: d.amount,
    referenceType: "customer_payment",
    referenceId: p.id,
    memo: `Payment ${number}${d.reference ? ` · ${d.reference}` : ""}`,
    createdBy: ctx.userId,
  });
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "customer.payment_received", entityType: "customer_payment", entityId: p.id, summary: `${number} ${c.name} ${d.amount}` });
  return p;
}

export async function getCustomerPayment(tx: Executor, ctx: ServiceContext, id: string) {
  const [p] = await tx
    .select({ payment: customerPayments, customerName: customers.name, customerPhone: customers.phone, methodName: paymentMethods.name })
    .from(customerPayments)
    .innerJoin(customers, eq(customers.id, customerPayments.customerId))
    .innerJoin(paymentMethods, eq(paymentMethods.id, customerPayments.methodId))
    .where(and(eq(customerPayments.tenantId, ctx.tenantId), eq(customerPayments.id, id)));
  if (!p) throw new NotFoundError(msg("We couldn't find this payment."));
  return { ...p, balanceAfter: await customerBalance(tx, ctx.tenantId, p.payment.customerId) };
}

/* ------------------------------------------------------------------ */
/* Suppliers                                                           */
/* ------------------------------------------------------------------ */

export const supplierSchema = z.object({
  name: z.string().trim().min(2, msg("Please enter a name.")).max(120),
  phone,
  email: z
    .union([z.literal(""), z.string().trim().email(msg("That email doesn't look right."))])
    .optional()
    .nullable()
    .transform((v) => (v ? v : null)),
  address: optText(300),
  city: optText(80),
  supplierType: z.enum(["manufacturer", "importer", "distributor", "wholesaler", "local_market", "other"]).default("distributor"),
  paymentTermsDays: z.coerce.number().int().min(0).max(365).default(0),
  creditLimit: optMoney,
  openingBalance: optMoney,
  verificationStatus: z.enum(["unverified", "verified"]).default("unverified"),
  notes: optText(1000),
});

export async function createSupplier(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "suppliers.manage");
  const d = parse(supplierSchema, input);
  const { openingBalance, ...fields } = d;
  const [s] = await tx
    .insert(suppliers)
    .values({ tenantId: ctx.tenantId, ...fields })
    .returning();
  if (openingBalance && toMinor(openingBalance) > BigInt(0)) {
    await postSupplierEntry(tx, { tenantId: ctx.tenantId, supplierId: s.id, entryType: "opening_balance", credit: openingBalance, memo: "Opening balance", createdBy: ctx.userId });
  }
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "supplier.created", entityType: "supplier", entityId: s.id, summary: s.name });
  return s;
}

export async function updateSupplier(tx: Tx, ctx: ServiceContext, id: string, input: unknown) {
  assertCan(ctx, "suppliers.manage");
  const d = parse(supplierSchema.omit({ openingBalance: true }), input);
  const [s] = await tx
    .update(suppliers)
    .set(d)
    .where(and(eq(suppliers.tenantId, ctx.tenantId), eq(suppliers.id, id)))
    .returning();
  if (!s) throw new NotFoundError(msg("We couldn't find this supplier."));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "supplier.updated", entityType: "supplier", entityId: id, summary: s.name });
  return s;
}

export async function getSupplier(tx: Executor, ctx: ServiceContext, id: string) {
  const [s] = await tx.select().from(suppliers).where(and(eq(suppliers.tenantId, ctx.tenantId), eq(suppliers.id, id)));
  if (!s) throw new NotFoundError(msg("We couldn't find this supplier."));
  const balance = await supplierBalance(tx, ctx.tenantId, id);
  const [stats] = rowsOf<{ receipts: number; purchased: string; returns: number; returned: string; on_time: number | null }>(
    await tx.execute(sql`
      select
        (select count(*)::int from goods_receipts where supplier_id = ${id}) as receipts,
        (select coalesce(sum(payable_total),0)::numeric(14,2) from goods_receipts where supplier_id = ${id}) as purchased,
        (select count(*)::int from purchase_returns where supplier_id = ${id}) as returns,
        (select coalesce(sum(total),0)::numeric(14,2) from purchase_returns where supplier_id = ${id}) as returned,
        (select round(100.0 * count(*) filter (where gr.received_at::date <= po.expected_at) / nullif(count(*) filter (where po.expected_at is not null), 0))::int
           from goods_receipts gr join purchase_orders po on po.id = gr.purchase_order_id where gr.supplier_id = ${id}) as on_time`),
  );
  return { ...s, balance, stats };
}

export async function listSuppliers(tx: Executor, ctx: ServiceContext, opts: { q?: string; page?: number; pageSize?: number }) {
  const pageSize = opts.pageSize ?? 50;
  const page = Math.max(1, opts.page ?? 1);
  const q = opts.q?.trim();
  const rows = rowsOf<{ id: string; name: string; phone: string | null; city: string | null; supplier_type: string; verification_status: string; balance: string; last_receipt_at: string | null }>(
    await tx.execute(sql`
      select s.id, s.name, s.phone, s.city, s.supplier_type, s.verification_status,
        coalesce((select sum(credit - debit) from supplier_ledger_entries l where l.supplier_id = s.id), 0)::numeric(14,2) as balance,
        (select max(received_at) from goods_receipts g where g.supplier_id = s.id) as last_receipt_at
      from suppliers s
      where s.tenant_id = ${ctx.tenantId} and s.is_active
        ${q ? sql`and (s.name ilike ${"%" + q + "%"} or s.phone ilike ${"%" + q + "%"} or s.city ilike ${"%" + q + "%"})` : sql``}
      order by s.name
      limit ${pageSize + 1} offset ${(page - 1) * pageSize}`),
  );
  return { rows: rows.slice(0, pageSize), hasMore: rows.length > pageSize, page };
}

export async function listSupplierOptions(tx: Executor, ctx: ServiceContext) {
  return tx
    .select({ id: suppliers.id, name: suppliers.name })
    .from(suppliers)
    .where(and(eq(suppliers.tenantId, ctx.tenantId), eq(suppliers.isActive, true)))
    .orderBy(asc(suppliers.name));
}

export async function recordSupplierPayment(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "suppliers.pay");
  const d = parse(paymentSchema, input);
  const [s] = await tx.select({ id: suppliers.id, name: suppliers.name }).from(suppliers).where(and(eq(suppliers.tenantId, ctx.tenantId), eq(suppliers.id, d.partyId)));
  if (!s) throw new NotFoundError(msg("We couldn't find this supplier."));
  await assertMethod(tx, ctx, d.methodId);
  const number = await nextNumber(tx, ctx.tenantId, "supplier_payment");
  const [p] = await tx
    .insert(supplierPayments)
    .values({ tenantId: ctx.tenantId, number, supplierId: s.id, methodId: d.methodId, amount: d.amount, reference: d.reference, notes: d.notes, createdBy: ctx.userId })
    .returning();
  await postSupplierEntry(tx, {
    tenantId: ctx.tenantId,
    supplierId: s.id,
    entryType: "payment",
    debit: d.amount,
    referenceType: "supplier_payment",
    referenceId: p.id,
    memo: `Payment ${number}${d.reference ? ` · ${d.reference}` : ""}`,
    createdBy: ctx.userId,
  });
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "supplier.payment_made", entityType: "supplier_payment", entityId: p.id, summary: `${number} ${s.name} ${d.amount}` });
  return p;
}

/** Recorded purchase prices from this supplier, per product (latest, average, min, max). */
export async function supplierPriceSummary(tx: Executor, ctx: ServiceContext, supplierId: string) {
  return rowsOf<{ product_id: string; sku: string; name: string; receipts: number; qty: number; avg_cost: string; min_cost: string; max_cost: string; last_cost: string; last_at: string; first_cost: string }>(
    await tx.execute(sql`
      select p.id as product_id, p.sku, p.name, count(*)::int as receipts, sum(gri.qty)::int as qty,
        round(sum(gri.qty * gri.unit_cost) / nullif(sum(gri.qty),0), 2) as avg_cost,
        min(gri.unit_cost) as min_cost, max(gri.unit_cost) as max_cost,
        (array_agg(gri.unit_cost order by gr.received_at desc))[1] as last_cost,
        (array_agg(gri.unit_cost order by gr.received_at asc))[1] as first_cost,
        max(gr.received_at) as last_at
      from goods_receipt_items gri
      join goods_receipts gr on gr.id = gri.goods_receipt_id
      join products p on p.id = gri.product_id
      where gri.tenant_id = ${ctx.tenantId} and gr.supplier_id = ${supplierId}
      group by p.id order by max(gr.received_at) desc limit 100`),
  );
}

export async function listSupplierPayments(tx: Executor, ctx: ServiceContext, supplierId: string) {
  return tx
    .select({ id: supplierPayments.id, number: supplierPayments.number, amount: supplierPayments.amount, paidAt: supplierPayments.paidAt, reference: supplierPayments.reference, methodName: paymentMethods.name })
    .from(supplierPayments)
    .innerJoin(paymentMethods, eq(paymentMethods.id, supplierPayments.methodId))
    .where(and(eq(supplierPayments.tenantId, ctx.tenantId), eq(supplierPayments.supplierId, supplierId)))
    .orderBy(desc(supplierPayments.paidAt))
    .limit(100);
}
