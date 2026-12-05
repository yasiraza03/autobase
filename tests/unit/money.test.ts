import { describe, expect, it } from "vitest";
import { applyBps, divRound, formatMoney, formatMoneyCompact, fromMinor, toMinor } from "@/lib/money";
import { priceLines } from "@/server/modules/sales/service";

describe("money", () => {
  it("parses and formats without floating point drift", () => {
    expect(toMinor("0.1") + toMinor("0.2")).toBe(toMinor("0.3"));
    expect(fromMinor(toMinor("1250.5"))).toBe("1250.50");
    expect(fromMinor(toMinor("-3.25"))).toBe("-3.25");
    expect(toMinor("1,250.75")).toBe(BigInt(125075));
  });

  it("rejects invalid amounts", () => {
    expect(() => toMinor("12.345")).toThrow();
    expect(() => toMinor("abc")).toThrow();
  });

  it("rounds half away from zero", () => {
    expect(divRound(BigInt(5), BigInt(2))).toBe(BigInt(3));
    expect(divRound(BigInt(-5), BigInt(2))).toBe(BigInt(-3));
    expect(divRound(BigInt(4), BigInt(3))).toBe(BigInt(1));
    expect(applyBps(toMinor("100"), 1700)).toBe(toMinor("17"));
    expect(applyBps(toMinor("0.05"), 5000)).toBe(BigInt(3)); // 2.5 paisa → 3
  });

  it("formats for display", () => {
    expect(formatMoney("1234567.5")).toBe("Rs 1,234,567.50");
    expect(formatMoney("-20")).toBe("−Rs 20.00");
    expect(formatMoneyCompact("1250000")).toBe("Rs 1250K");
    expect(formatMoneyCompact("12500000")).toBe("Rs 12.5M");
  });

  it("displays weighted-average unit costs and rounds fractional paisa exactly", () => {
    expect(formatMoney("4000.0000")).toBe("Rs 4,000.00");
    expect(formatMoney("0.0050")).toBe("Rs 0.01");
    expect(formatMoney("-0.0050")).toBe("−Rs 0.01");
    expect(formatMoney("1,234.5678")).toBe("Rs 1,234.57");
    expect(formatMoney("999999999999.9950")).toBe("Rs 1,000,000,000,000.00");
    expect(formatMoneyCompact("1250000.0000")).toBe("Rs 1250K");
    expect(() => toMinor("4000.0000")).toThrow();
  });
});

describe("priceLines", () => {
  const line = (sku: string, price: string, qty: number, discount = "0", tax = 0) => ({
    productId: sku,
    sku,
    description: sku,
    qty,
    unitPrice: toMinor(price),
    discount: toMinor(discount),
    taxRateBps: tax,
    minStock: 0,
  });

  it("totals lines, discounts and tax exactly", () => {
    const r = priceLines([line("A", "100", 3, "10"), line("B", "49.99", 2, "0", 1700)], BigInt(0));
    expect(fromMinor(r.subtotal)).toBe("399.98");
    expect(fromMinor(r.discountTotal)).toBe("10.00");
    expect(fromMinor(r.taxTotal)).toBe("17.00"); // 99.98 × 17% = 16.9966 → 17.00
    expect(fromMinor(r.total)).toBe("406.98");
  });

  it("allocates an order discount across lines and sums exactly", () => {
    const r = priceLines([line("A", "10", 1), line("B", "10", 1), line("C", "10", 1)], toMinor("10"));
    expect(fromMinor(r.discountTotal)).toBe("10.00");
    expect(fromMinor(r.total)).toBe("20.00");
    expect(r.lines.map((l) => fromMinor(l.discount))).toEqual(["3.33", "3.33", "3.34"]);
  });

  it("rejects discounts larger than the line or order", () => {
    expect(() => priceLines([line("A", "10", 1, "11")], BigInt(0))).toThrow();
    expect(() => priceLines([line("A", "10", 1)], toMinor("11"))).toThrow();
  });
});
