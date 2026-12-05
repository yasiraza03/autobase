import { describe, expect, it } from "vitest";
import { parseCsv, parseCsvRecords, toCsv } from "@/lib/csv";
import { classify } from "@/server/modules/assistant/intents";
import { extractYear, matchVehicles, stripVehicleAndYear } from "@/server/modules/catalog/search";
import { normalizePartNumber } from "@/lib/text";
import { resolveRange, rangeToInstants } from "@/lib/dates";

describe("csv", () => {
  it("parses quotes, escaped quotes, CRLF and BOM", () => {
    const rows = parseCsv('﻿a,b,c\r\n"x, y","he said ""hi""",3\n\n');
    expect(rows).toEqual([
      ["a", "b", "c"],
      ["x, y", 'he said "hi"', "3"],
    ]);
  });
  it("normalizes headers", () => {
    const { headers, records } = parseCsvRecords("Item Code,Retail Price\nA1,100\n");
    expect(headers).toEqual(["item_code", "retail_price"]);
    expect(records[0]).toEqual({ item_code: "A1", retail_price: "100" });
  });
  it("escapes formula injection on export", () => {
    expect(toCsv(["n"], [["=HYPERLINK(1)"], ["-5"]])).toBe("n\r\n'=HYPERLINK(1)\r\n-5\r\n");
  });
  it("rejects unterminated quotes", () => {
    expect(() => parseCsv('a,"b\n')).toThrow();
  });
});

describe("assistant intents", () => {
  it.each([
    ["What were today's sales?", "sales_summary"],
    ["Which products need replenishment?", "replenishment"],
    ["Which products have had no sales for 90 days?", "dead_stock"],
    ["Which supplier offered the lowest recorded purchase price for air filter?", "lowest_supplier_price"],
    ["What is my cheapest verified alternative for brake pads?", "cheapest_alternative"],
    ["Which clutch plates fit Honda CG125?", "compatibility"],
    ["Show compatible products for Toyota Corolla 2015", "compatibility"],
    ["customers with overdue udhaar", "overdue_customers"],
    ["Draft purchase orders for low stock items", "draft_purchase_orders"],
    ["is air filter in stock", "stock_check"],
  ])("%s → %s", (q, kind) => {
    expect(classify(q).kind).toBe(kind);
  });
  it.each([
    ["How much did I sell today?", { kind: "sales_summary", period: "today" }],
    ["aaj kitna paisa kamaya?", { kind: "sales_summary", period: "today" }],
    ["kal kitni sale hui thi?", { kind: "sales_summary", period: "yesterday" }],
    ["آج کتنی سیل ہوئی؟", { kind: "sales_summary", period: "today" }],
    ["اس مہینے کتنی فروخت ہوئی", { kind: "sales_summary", period: "month" }],
    ["Who owes me money?", { kind: "who_owes" }],
    ["kon kon udhaar de kar gaya hai?", { kind: "who_owes" }],
    ["کس کس پر میرا ادھار ہے؟", { kind: "who_owes" }],
    ["Ahmed ka kitna udhaar baqi hai?", { kind: "customer_balance", name: "Ahmed" }],
    ["how much does Bilal Khan owe", { kind: "customer_balance", name: "Bilal Khan" }],
    ["احمد کا کتنا ادھار ہے", { kind: "customer_balance", name: "احمد" }],
    ["mera kitna udhaar hai", { kind: "who_owes" }],
    ["mera konsa saman khatam hone wala hai?", { kind: "running_low" }],
    ["What is running low?", { kind: "running_low" }],
    ["کون سا سامان ختم ہونے والا ہے؟", { kind: "running_low" }],
  ])("everyday: %s", (q, intent) => {
    expect(classify(q)).toEqual(intent);
  });
  it("reads day counts for dead stock", () => {
    expect(classify("products with no sales in 30 days")).toEqual({ kind: "dead_stock", days: 30 });
  });
});

describe("vehicle matching", () => {
  const index = [
    { model_id: "cg", manufacturer: "Honda", model: "CG125", category: "motorcycle", aliases: "CG 125|سی جی 125" },
    { model_id: "cd", manufacturer: "Honda", model: "CD70", category: "motorcycle", aliases: "CD 70|Honda 70" },
    { model_id: "cor", manufacturer: "Toyota", model: "Corolla", category: "car", aliases: "Corola" },
  ];
  it("matches compact and spaced model names", () => {
    expect(matchVehicles("honda cg 125 clutch plate", index)[0].modelId).toBe("cg");
    expect(matchVehicles("CG125 clutch", index)[0].modelId).toBe("cg");
    expect(matchVehicles("toyota corolla 2015 brake pads", index)[0].modelId).toBe("cor");
    expect(matchVehicles("brake pads", index)).toHaveLength(0);
  });
  it("extracts the part phrase and year", () => {
    const v = matchVehicles("Honda CG125 2020 clutch plate", index)[0];
    expect(extractYear("Honda CG125 2020 clutch plate")).toBe(2020);
    expect(stripVehicleAndYear("Which clutch plates fit Honda CG125 2020?", v, index)).toBe("clutch plates");
  });
  it("normalizes part numbers", () => {
    expect(normalizePartNumber("22201-KTE-910")).toBe("22201KTE910");
    expect(normalizePartNumber(" 04465 02220 ")).toBe("0446502220");
  });
});

describe("dates", () => {
  it("computes Karachi business-day boundaries in UTC", () => {
    const { start, end } = rangeToInstants({ from: "2026-03-10", to: "2026-03-10" }, "Asia/Karachi");
    expect(start.toISOString()).toBe("2026-03-09T19:00:00.000Z");
    expect(end.toISOString()).toBe("2026-03-10T19:00:00.000Z");
  });
  it("orders custom ranges", () => {
    expect(resolveRange({ range: "custom", from: "2026-05-10", to: "2026-05-01" })).toMatchObject({ from: "2026-05-01", to: "2026-05-10" });
  });
});
