"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { ProductPicker, type PickedProduct } from "./product-picker";

export type Line = { productId: string; sku: string; name: string; qty: number; unitCost?: string; onHand?: number };

/**
 * Editable list of product lines. Emits hidden inputs `items.N.productId`,
 * `items.N.qty` and (optionally) `items.N.unitCost` for the server action.
 */
export function LineItems({ initial = [], withCost = false, costLabel = "Unit cost", showStock = true }: { initial?: Line[]; withCost?: boolean; costLabel?: string; showStock?: boolean }) {
  const [lines, setLines] = useState<Line[]>(initial);
  const add = (p: PickedProduct) =>
    setLines((ls) => (ls.some((l) => l.productId === p.id) ? ls.map((l) => (l.productId === p.id ? { ...l, qty: l.qty + 1 } : l)) : [...ls, { productId: p.id, sku: p.sku, name: p.name, qty: 1, unitCost: p.costPrice ?? "", onHand: p.onHand }]));
  const update = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const total = withCost ? lines.reduce((a, l) => a + (Number(l.unitCost) || 0) * l.qty, 0) : 0;
  return (
    <div className="space-y-3">
      <ProductPicker onPick={add} />
      {lines.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-subtle">Search above to add products.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-left text-xs text-subtle">
              <tr><th className="px-3 py-2">Product</th>{showStock ? <th className="px-3 py-2 text-right">On hand</th> : null}<th className="w-28 px-3 py-2">Qty</th>{withCost ? <th className="w-36 px-3 py-2">{costLabel}</th> : null}{withCost ? <th className="px-3 py-2 text-right">Line total</th> : null}<th className="w-10" /></tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.productId} className="border-t border-border">
                  <td className="px-3 py-2">
                    <input type="hidden" name={`items.${i}.productId`} value={l.productId} />
                    <span className="block font-medium">{l.name}</span><span className="font-mono text-xs text-subtle">{l.sku}</span>
                  </td>
                  {showStock ? <td className="tabular px-3 py-2 text-right text-muted">{l.onHand ?? "—"}</td> : null}
                  <td className="px-3 py-2"><input name={`items.${i}.qty`} type="number" min={1} value={l.qty} onChange={(e) => update(i, { qty: Math.max(1, Number(e.target.value) || 1) })} className="h-8 w-24 rounded-md border border-border bg-surface px-2 text-sm tabular" aria-label={`Quantity for ${l.sku}`} /></td>
                  {withCost ? <td className="px-3 py-2"><input name={`items.${i}.unitCost`} inputMode="decimal" value={l.unitCost ?? ""} onChange={(e) => update(i, { unitCost: e.target.value })} className="h-8 w-32 rounded-md border border-border bg-surface px-2 text-sm tabular" aria-label={`${costLabel} for ${l.sku}`} /></td> : null}
                  {withCost ? <td className="tabular px-3 py-2 text-right">{((Number(l.unitCost) || 0) * l.qty).toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td> : null}
                  <td className="px-2"><button type="button" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="rounded p-1.5 text-subtle hover:bg-danger-soft hover:text-danger" aria-label={`Remove ${l.sku}`}><Trash2 className="h-4 w-4" /></button></td>
                </tr>
              ))}
            </tbody>
            {withCost ? <tfoot><tr className="border-t border-border bg-surface-2/60"><td colSpan={showStock ? 4 : 3} className="px-3 py-2 text-right text-xs text-subtle">Total</td><td className="tabular px-3 py-2 text-right font-semibold">{total.toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td><td /></tr></tfoot> : null}
          </table>
        </div>
      )}
    </div>
  );
}
