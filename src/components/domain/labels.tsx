import { Badge, type Tone } from "@/components/ui/badge";
import { msg } from "@/i18n/msg";
import { getT } from "@/i18n/server";

export const MOVEMENT_LABELS: Record<string, string> = {
  opening_stock: msg("Opening stock"),
  purchase_receipt: msg("Purchase receipt"),
  sale: msg("Sale"),
  customer_return: msg("Customer return"),
  supplier_return: msg("Return to supplier"),
  damage: msg("Damage / loss"),
  adjustment: msg("Adjustment"),
  transfer_out: msg("Transfer out"),
  transfer_in: msg("Transfer in"),
  count_correction: msg("Count correction"),
  sale_void: msg("Sale voided"),
};

const FITMENT_STATUS: Record<string, { label: string; tone: Tone; hint: string }> = {
  verified: { label: msg("Verified"), tone: "success", hint: msg("Reviewed with evidence by your business.") },
  reviewed: { label: msg("Reviewed"), tone: "info", hint: msg("Checked by a reviewer; not yet verified with evidence.") },
  unverified: { label: msg("Unverified"), tone: "warning", hint: msg("Recorded but not checked. Confirm with the customer's old part or vehicle details.") },
  disputed: { label: msg("Disputed"), tone: "danger", hint: msg("Someone reported this may not fit. Check before selling.") },
  rejected: { label: msg("Rejected"), tone: "neutral", hint: msg("Marked as not fitting.") },
};

export async function FitmentStatusBadge({ status }: { status: string }) {
  const t = await getT();
  const s = FITMENT_STATUS[status] ?? { label: status, tone: "neutral" as Tone, hint: "" };
  return <Badge tone={s.tone} title={s.hint ? t(s.hint) : undefined}>{t(s.label)}</Badge>;
}

export const FITMENT_TYPE_LABELS: Record<string, string> = {
  direct: msg("Direct fit"),
  conditional: msg("Fits with conditions"),
  requires_modification: msg("Needs modification"),
  similar_unverified: msg("Similar — unverified"),
};

const TIER: Record<string, { label: string; tone: Tone }> = {
  same_part_number: { label: msg("Same part number"), tone: "success" },
  verified_fit: { label: msg("Verified fit"), tone: "success" },
  conditional: { label: msg("Conditional fit"), tone: "info" },
  unverified: { label: msg("Unverified — check before selling"), tone: "warning" },
  disputed: { label: msg("Disputed"), tone: "danger" },
};

export async function TierBadge({ tier }: { tier: string }) {
  const t = await getT();
  const x = TIER[tier] ?? { label: tier, tone: "neutral" as Tone };
  return <Badge tone={x.tone}>{t(x.label)}</Badge>;
}

export async function QtyBadge({ qty, min = 0 }: { qty: number; min?: number }) {
  const t = await getT();
  if (qty < 0) return <Badge tone="danger">{qty}</Badge>;
  if (qty === 0) return <Badge tone="warning">{t("Out")}</Badge>;
  if (qty <= min) return <Badge tone="warning">{t("{qty} low", { qty })}</Badge>;
  return <span className="tabular">{qty}</span>;
}

export const TRANSFER_TONE = { in_transit: "warning", received: "success", cancelled: "neutral" } as const;

export const CUSTOMER_TYPES: Record<string, string> = { retail: msg("Retail"), mechanic: msg("Mechanic"), workshop: msg("Workshop"), wholesale: msg("Wholesale"), fleet: msg("Fleet") };
export const SUPPLIER_TYPES: Record<string, string> = { manufacturer: msg("Manufacturer"), importer: msg("Importer"), distributor: msg("Distributor"), wholesaler: msg("Wholesaler"), local_market: msg("Local market"), other: msg("Other") };

export const EVIDENCE_LABELS: Record<string, string> = {
  oem_catalog: msg("OEM catalog / part number"),
  supplier_document: msg("Supplier document"),
  physical_verification: msg("Physically checked on vehicle"),
  mechanic_confirmation: msg("Mechanic confirmation"),
  customer_feedback: msg("Customer feedback"),
  other: msg("Other"),
};
