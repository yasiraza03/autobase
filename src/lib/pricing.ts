import { msg } from "@/i18n/msg";
import { ValidationError } from "./errors";
import { applyBps, divRound, sumMinor, type Minor } from "./money";

/**
 * Pure line pricing shared by the server (authoritative) and the POS (preview).
 * Prices are tax-exclusive; tax is applied per line after discounts.
 * The order discount is allocated pro-rata to lines by net amount.
 */
export type PricedLine = {
  productId: string;
  sku: string;
  description: string;
  qty: number;
  unitPrice: Minor;
  gross: Minor;
  discount: Minor;
  taxRateBps: number;
  tax: Minor;
  lineTotal: Minor;
  minStock: number;
};

export function priceLines(
  lines: Array<Omit<PricedLine, "gross" | "tax" | "lineTotal">>,
  orderDiscount: Minor,
): { lines: PricedLine[]; subtotal: Minor; discountTotal: Minor; taxTotal: Minor; total: Minor } {
  const withGross = lines.map((l) => ({ ...l, gross: l.unitPrice * BigInt(l.qty) }));
  for (const l of withGross) {
    if (l.discount < BigInt(0) || l.discount > l.gross) throw new ValidationError(msg("Discount on {sku} cannot exceed the line amount.")).with({ sku: l.sku });
  }
  const netBefore = withGross.map((l) => l.gross - l.discount);
  const sumNet = sumMinor(netBefore);
  if (orderDiscount < BigInt(0) || orderDiscount > sumNet) throw new ValidationError(msg("Order discount cannot exceed the order amount."));
  let allocated = BigInt(0);
  const priced: PricedLine[] = withGross.map((l, i) => {
    let share = BigInt(0);
    if (orderDiscount > BigInt(0) && sumNet > BigInt(0)) {
      share = i === withGross.length - 1 ? orderDiscount - allocated : divRound(orderDiscount * netBefore[i], sumNet);
      if (share > netBefore[i]) share = netBefore[i];
      allocated += share;
    }
    const discount = l.discount + share;
    const net = l.gross - discount;
    const tax = applyBps(net, l.taxRateBps);
    return { ...l, discount, tax, lineTotal: net + tax };
  });
  const subtotal = sumMinor(priced.map((l) => l.gross));
  const discountTotal = sumMinor(priced.map((l) => l.discount));
  const taxTotal = sumMinor(priced.map((l) => l.tax));
  return { lines: priced, subtotal, discountTotal, taxTotal, total: subtotal - discountTotal + taxTotal };
}

