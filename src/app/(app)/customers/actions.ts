"use server";

import type { ActionState } from "@/server/action";
import { getT } from "@/i18n/server";
import { msg } from "@/i18n/msg";
import { str, tenantAction } from "@/server/tenant-action";
import { addCustomerVehicle, createCustomer, createSupplier, recordCustomerPayment, recordSupplierPayment, updateCustomer, updateSupplier } from "@/server/modules/parties/service";

const partyFields = (form: FormData) => ({
  name: form.get("name"),
  phone: str(form, "phone") ?? null,
  email: str(form, "email") ?? null,
  address: str(form, "address") ?? null,
  city: str(form, "city") ?? null,
  creditLimit: str(form, "creditLimit") ?? null,
  paymentTermsDays: str(form, "paymentTermsDays") ?? "0",
  notes: str(form, "notes") ?? null,
});

export async function saveCustomerAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = str(form, "id");
  return tenantAction("customers.manage", async (tx, ctx) => {
    const input = { ...partyFields(form), customerType: str(form, "customerType") ?? "retail" };
    if (id) {
      await updateCustomer(tx, ctx, id, input);
      return { redirect: `/customers/${id}` };
    }
    const c = await createCustomer(tx, ctx, { ...input, openingBalance: str(form, "openingBalance") ?? null });
    return { redirect: `/customers/${c.id}?created=1` };
  });
}

export async function customerPaymentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("customers.collect", async (tx, ctx) => {
    const p = await recordCustomerPayment(tx, ctx, { partyId: form.get("partyId"), methodId: form.get("methodId"), amount: form.get("amount"), reference: str(form, "reference") ?? null, notes: str(form, "notes") ?? null });
    const t = await getT();
    return { message: t("Payment {number} recorded.", { number: p.number }) };
  });
}

export async function addVehicleAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("customers.manage", async (tx, ctx) => {
    await addCustomerVehicle(tx, ctx, String(form.get("customerId")), { description: form.get("description"), registrationNo: str(form, "registrationNo") ?? null, year: str(form, "year") ?? "", variantId: str(form, "variantId") ?? "" });
    return { message: msg("Vehicle added.") };
  });
}

export async function saveSupplierAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = str(form, "id");
  return tenantAction("suppliers.manage", async (tx, ctx) => {
    const input = { ...partyFields(form), supplierType: str(form, "supplierType") ?? "distributor", verificationStatus: str(form, "verificationStatus") ?? "unverified" };
    if (id) {
      await updateSupplier(tx, ctx, id, input);
      return { redirect: `/suppliers/${id}` };
    }
    const s = await createSupplier(tx, ctx, { ...input, openingBalance: str(form, "openingBalance") ?? null });
    return { redirect: `/suppliers/${s.id}?created=1` };
  });
}

export async function supplierPaymentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("suppliers.pay", async (tx, ctx) => {
    const p = await recordSupplierPayment(tx, ctx, { partyId: form.get("partyId"), methodId: form.get("methodId"), amount: form.get("amount"), reference: str(form, "reference") ?? null, notes: str(form, "notes") ?? null });
    const t = await getT();
    return { message: t("Payment {number} recorded.", { number: p.number }) };
  });
}
