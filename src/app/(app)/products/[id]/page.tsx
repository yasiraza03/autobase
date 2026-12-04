import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { DescList, EmptyState, Money, Notice, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { FitmentStatusBadge, FITMENT_TYPE_LABELS, MOVEMENT_LABELS } from "@/components/domain/labels";
import { GRADES } from "@/components/products/product-form";
import { formatDateTime } from "@/lib/dates";
import { isAppError } from "@/lib/errors";
import { can, requireTenant } from "@/server/context";
import { getProduct, priceHistory, purchasePriceHistory } from "@/server/modules/products/service";
import { listMovements, productStockByWarehouse } from "@/server/modules/inventory/service";
import { fitmentsForPart } from "@/server/modules/catalog/fitment";

export const metadata: Metadata = { title: "Product" };

const PRICE_FIELD: Record<string, string> = { retailPrice: "Retail", wholesalePrice: "Wholesale", costPrice: "Cost" };

export default async function ProductPage({ params, searchParams }: PageProps<"/products/[id]">) {
  const ctx = await requireTenant("products.view");
  const { id } = await params;
  const sp = await searchParams;
  const canCost = can(ctx, "products.view_cost");
  const data = await pageData(ctx, async (tx) => {
    const row = await getProduct(tx, ctx, id);
    return {
      row,
      stock: await productStockByWarehouse(tx, ctx, id),
      prices: await priceHistory(tx, ctx, id),
      purchases: canCost ? await purchasePriceHistory(tx, ctx, id) : [],
      moves: can(ctx, "inventory.view") ? (await listMovements(tx, ctx, { productId: id, pageSize: 15 })).rows : [],
      fitments: row.product.partId && can(ctx, "catalog.view") ? await fitmentsForPart(tx, row.product.partId) : [],
    };
  }).catch((e) => {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  });
  const p = data.row.product;
  const total = data.stock.reduce((a, s) => a + Number(s.qtyOnHand), 0);
  const visibleFitments = data.fitments.filter((f) => f.status !== "rejected");
  const margin = canCost && Number(p.retailPrice) > 0 ? (((Number(p.retailPrice) - Number(p.costPrice)) / Number(p.retailPrice)) * 100).toFixed(1) : null;

  return (
    <div>
      <PageHeader
        title={p.name}
        crumbs={[{ href: "/products", label: "Products" }, { label: p.sku }]}
        description={<span className="flex flex-wrap items-center gap-2"><span className="font-mono">{p.sku}</span>{data.row.brandName ? <span>· {data.row.brandName}</span> : null}<Badge>{GRADES[p.grade] ?? p.grade}</Badge>{!p.isActive ? <Badge tone="warning">Inactive</Badge> : null}</span>}
        actions={can(ctx, "products.manage") ? <ButtonLink href={`/products/${p.id}/edit`}><Pencil className="h-4 w-4" /> Edit</ButtonLink> : null}
      />
      {sp.created ? <div className="mb-5"><Notice tone="success">Product created.</Notice></div> : null}
      {sp.saved ? <div className="mb-5"><Notice tone="success">Changes saved.</Notice></div> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Details" />
            <CardBody>
              <DescList items={[
                { label: "OEM number", value: p.oemNumber ? <span className="font-mono">{p.oemNumber}</span> : null },
                { label: "Aftermarket number", value: p.aftermarketNumber ? <span className="font-mono">{p.aftermarketNumber}</span> : null },
                { label: "Barcode", value: p.barcode ? <span className="font-mono">{p.barcode}</span> : null },
                { label: "Canonical part", value: p.partId && data.row.partName ? <Link className="text-accent hover:underline" href={`/parts/${p.partId}`}>{data.row.partName}</Link> : <span className="text-subtle">Not linked — fitment can&apos;t be shown</span> },
                { label: "Category", value: data.row.categoryName },
                { label: "Manufacturer / origin", value: p.manufacturer },
                { label: "Default supplier", value: data.row.supplierName && p.defaultSupplierId ? <Link className="hover:text-accent" href={`/suppliers/${p.defaultSupplierId}`}>{data.row.supplierName}</Link> : null },
                { label: "Condition", value: p.condition },
                { label: "Stock rule", value: `Min ${p.minStock}${p.maxStock !== null ? ` · Max ${p.maxStock}` : ""} ${p.unit}` },
                { label: "Notes", value: p.description },
              ]} />
            </CardBody>
          </Card>

          {can(ctx, "catalog.view") ? (
            <Card>
              <CardHeader title="Vehicle compatibility" description="From the linked canonical part. Status shows how much each fitment has been checked." actions={p.partId && can(ctx, "fitment.submit") ? <ButtonLink href={`/parts/fitment/new?partId=${p.partId}`} size="sm">Add fitment</ButtonLink> : null} />
              {!p.partId ? (
                <EmptyState title="No canonical part linked" description="Link this product to a canonical part to see and record which vehicles it fits." action={can(ctx, "products.manage") ? <ButtonLink href={`/products/${p.id}/edit`} size="sm">Link a part</ButtonLink> : null} />
              ) : visibleFitments.length === 0 ? (
                <EmptyState title="No fitment recorded" description="Nothing is known about which vehicles this part fits. Autobase never guesses compatibility." />
              ) : (
                <Table>
                  <THead><tr><Th>Vehicle</Th><Th>Years</Th><Th>Type</Th><Th>Status</Th></tr></THead>
                  <TBody>
                    {visibleFitments.map((f) => (
                      <Tr key={f.id}>
                        <Td><Link href={`/parts/fitment/${f.id}`} className="hover:text-accent">{f.vehicle.label}</Link>{f.conditions ? <div className="text-xs text-subtle">{f.conditions}</div> : null}</Td>
                        <Td className="tabular">{f.yearFrom ?? "…"}–{f.yearTo ?? "…"}</Td>
                        <Td>{FITMENT_TYPE_LABELS[f.fitmentType] ?? f.fitmentType}</Td>
                        <Td><FitmentStatusBadge status={f.status} /></Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              )}
            </Card>
          ) : null}

          {data.moves.length ? (
            <Card>
              <CardHeader title="Recent stock movements" actions={<ButtonLink href={`/inventory/movements?productId=${p.id}`} size="sm" variant="ghost">All movements</ButtonLink>} />
              <Table>
                <THead><tr><Th>When</Th><Th>Type</Th><Th>Warehouse</Th><Th className="text-right">Qty</Th><Th className="text-right">Balance</Th></tr></THead>
                <TBody>
                  {data.moves.map((m) => (
                    <Tr key={m.id}>
                      <Td className="whitespace-nowrap text-xs text-muted">{formatDateTime(m.createdAt, ctx.settings.timezone)}</Td>
                      <Td>{MOVEMENT_LABELS[m.type] ?? m.type}{m.notes ? <div className="max-w-xs truncate text-xs text-subtle">{m.notes}</div> : null}</Td>
                      <Td>{m.warehouseName}</Td>
                      <Td className={m.qty < 0 ? "tabular text-right text-danger" : "tabular text-right text-success"}>{m.qty > 0 ? `+${m.qty}` : m.qty}</Td>
                      <Td className="tabular text-right">{m.balanceAfter}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </Card>
          ) : null}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Prices" />
            <CardBody className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-muted">Retail</span><Money value={p.retailPrice} className="font-semibold" /></div>
              <div className="flex justify-between"><span className="text-muted">Wholesale</span><Money value={p.wholesalePrice} /></div>
              {canCost ? <div className="flex justify-between"><span className="text-muted">Cost</span><Money value={p.costPrice} /></div> : null}
              {margin ? <div className="flex justify-between"><span className="text-muted">Retail margin</span><span className="tabular">{margin}%</span></div> : null}
              <div className="flex justify-between"><span className="text-muted">Tax</span><span className="tabular">{(p.taxRateBps / 100).toFixed(2)}%</span></div>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Stock by warehouse" description={`${total} ${p.unit} in total`} />
            <CardBody className="space-y-2 text-sm">
              {data.stock.map((s) => (
                <div key={s.warehouseId} className="flex justify-between">
                  <span className="text-muted">{s.warehouseName}</span>
                  <span className={Number(s.qtyOnHand) < 0 ? "tabular text-danger" : "tabular"}>{s.qtyOnHand}{canCost && Number(s.qtyOnHand) > 0 ? <span className="ml-2 text-xs text-subtle">@ {Number(s.avgCost).toFixed(2)}</span> : null}</span>
                </div>
              ))}
              {can(ctx, "inventory.adjust") ? <ButtonLink href={`/inventory/adjust?productId=${p.id}`} size="sm" className="mt-2 w-full">Adjust stock</ButtonLink> : null}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Price history" />
            {data.prices.length === 0 ? <CardBody className="text-sm text-subtle">No price changes recorded.</CardBody> : (
              <ul className="divide-y divide-border text-sm">
                {data.prices.filter((h) => canCost || h.field !== "costPrice").map((h) => (
                  <li key={h.id} className="px-5 py-2.5">
                    <div className="flex justify-between"><span>{PRICE_FIELD[h.field] ?? h.field}</span><span className="tabular"><Money value={h.oldValue} muted /> → <Money value={h.newValue} /></span></div>
                    <div className="text-xs text-subtle">{formatDateTime(h.createdAt, ctx.settings.timezone)} · {h.userName ?? "System"}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {canCost ? (
            <Card>
              <CardHeader title="Purchase history" description="Landed cost includes freight and discounts." />
              {data.purchases.length === 0 ? <CardBody className="text-sm text-subtle">Not purchased yet.</CardBody> : (
                <ul className="divide-y divide-border text-sm">
                  {data.purchases.map((h, i) => (
                    <li key={i} className="px-5 py-2.5">
                      <div className="flex justify-between"><Link href={`/suppliers/${h.supplier_id}`} className="hover:text-accent">{h.supplier_name}</Link><Money value={h.landed_unit_cost} /></div>
                      <div className="text-xs text-subtle">{h.number} · {h.qty} @ {Number(h.unit_cost).toFixed(2)} · {formatDateTime(h.received_at, ctx.settings.timezone)}</div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
