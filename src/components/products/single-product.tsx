"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { useT } from "@/i18n/client";
import { ProductPicker, type PickedProduct } from "./product-picker";

/** Pick exactly one product; submits it as a hidden input. */
export function SingleProduct({ name = "productId", initial }: { name?: string; initial?: Pick<PickedProduct, "id" | "sku" | "name" | "onHand"> | null }) {
  const t = useT();
  const [p, setP] = useState(initial ?? null);
  if (!p) return <ProductPicker onPick={setP} autoFocus />;
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border bg-surface-2 px-3 py-2">
      <input type="hidden" name={name} value={p.id} />
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{p.name}</span><span className="font-mono text-xs text-subtle">{p.sku} · {t("{n} on hand (all warehouses)", { n: p.onHand })}</span></span>
      <button type="button" onClick={() => setP(null)} className="rounded p-1 text-subtle hover:text-fg" aria-label={t("Change product")}><X className="h-4 w-4" /></button>
    </div>
  );
}
