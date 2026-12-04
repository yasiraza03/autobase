import { Badge, type Tone } from "@/components/ui/badge";

export const MOVEMENT_LABELS: Record<string, string> = {
  opening_stock: "Opening stock",
  purchase_receipt: "Purchase receipt",
  sale: "Sale",
  customer_return: "Customer return",
  supplier_return: "Return to supplier",
  damage: "Damage / loss",
  adjustment: "Adjustment",
  transfer_out: "Transfer out",
  transfer_in: "Transfer in",
  count_correction: "Count correction",
  sale_void: "Sale voided",
};

const FITMENT_STATUS: Record<string, { label: string; tone: Tone; hint: string }> = {
  verified: { label: "Verified", tone: "success", hint: "Reviewed with evidence by your business." },
  reviewed: { label: "Reviewed", tone: "info", hint: "Checked by a reviewer; not yet verified with evidence." },
  unverified: { label: "Unverified", tone: "warning", hint: "Recorded but not checked. Confirm with the customer's old part or vehicle details." },
  disputed: { label: "Disputed", tone: "danger", hint: "Someone reported this may not fit. Check before selling." },
  rejected: { label: "Rejected", tone: "neutral", hint: "Marked as not fitting." },
};

export function FitmentStatusBadge({ status }: { status: string }) {
  const s = FITMENT_STATUS[status] ?? { label: status, tone: "neutral" as Tone, hint: "" };
  return <Badge tone={s.tone} title={s.hint}>{s.label}</Badge>;
}

export const FITMENT_TYPE_LABELS: Record<string, string> = {
  direct: "Direct fit",
  conditional: "Fits with conditions",
  requires_modification: "Needs modification",
  similar_unverified: "Similar — unverified",
};

const TIER: Record<string, { label: string; tone: Tone }> = {
  same_part_number: { label: "Same part number", tone: "success" },
  verified_fit: { label: "Verified fit", tone: "success" },
  conditional: { label: "Conditional fit", tone: "info" },
  unverified: { label: "Unverified — check before selling", tone: "warning" },
  disputed: { label: "Disputed", tone: "danger" },
};

export function TierBadge({ tier }: { tier: string }) {
  const t = TIER[tier] ?? { label: tier, tone: "neutral" as Tone };
  return <Badge tone={t.tone}>{t.label}</Badge>;
}

export function QtyBadge({ qty, min = 0 }: { qty: number; min?: number }) {
  if (qty < 0) return <Badge tone="danger">{qty}</Badge>;
  if (qty === 0) return <Badge tone="warning">Out</Badge>;
  if (qty <= min) return <Badge tone="warning">{qty} low</Badge>;
  return <span className="tabular">{qty}</span>;
}

export const TRANSFER_TONE = { in_transit: "warning", received: "success", cancelled: "neutral" } as const;

export const CUSTOMER_TYPES: Record<string, string> = { retail: "Retail", mechanic: "Mechanic", workshop: "Workshop", wholesale: "Wholesale", fleet: "Fleet" };
export const SUPPLIER_TYPES: Record<string, string> = { manufacturer: "Manufacturer", importer: "Importer", distributor: "Distributor", wholesaler: "Wholesaler", local_market: "Local market", other: "Other" };

export const EVIDENCE_LABELS: Record<string, string> = {
  oem_catalog: "OEM catalog / part number",
  supplier_document: "Supplier document",
  physical_verification: "Physically checked on vehicle",
  mechanic_confirmation: "Mechanic confirmation",
  customer_feedback: "Customer feedback",
  other: "Other",
};
