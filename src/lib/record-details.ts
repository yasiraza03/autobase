import { msg } from "@/i18n/msg";

export type DetailCell = { key: string; label: string; value: string | number | boolean | null; kind?: "money" | "date" | "datetime"; href?: string };
export type DetailSection = { key: string; title: string; columns: { key: string; label: string }[]; rows: { id: string; href?: string; cells: DetailCell[] }[]; moreHref?: string };
export type RecordDetailsData = { fields: DetailCell[]; sections: DetailSection[] };

export const DETAIL_LABELS: Record<string, string> = {
  name: msg("Name"), number: msg("Number"), sku: msg("Item code (SKU)"), description: msg("Description"), notes: msg("Notes"),
  customerPhone: msg("Customer phone"), customerAddress: msg("Customer address"), resolvedAt: msg("Resolved at"),
  actorName: msg("Person"), actorId: msg("Person"), raisedBy: msg("Reported by"), resolvedBy: msg("Resolved by"), resolutionNote: msg("Resolution"), details: msg("Details"), fromStatus: msg("Previous status"), toStatus: msg("New status"), customerType: msg("Type"), supplierType: msg("Type"), verificationStatus: msg("Verification"), expectedAt: msg("Expected date"), ip: msg("IP address"),
  customerId: msg("Customer"), supplierId: msg("Supplier"), productId: msg("Item"), partId: msg("Part"), warehouseId: msg("Store / godown"),
  fromWarehouseId: msg("From warehouse"), toWarehouseId: msg("To warehouse"), branchId: msg("Branch"), categoryId: msg("Category"), parentId: msg("Parent category"),
  brandId: msg("Brand"), manufacturerId: msg("Manufacturer"), modelId: msg("Model"), generationId: msg("Generation"), variantId: msg("Vehicle variant"),
  methodId: msg("Paid by"), refundMethodId: msg("Refund method"), defaultSupplierId: msg("Usual supplier"), variantOfId: msg("Variant of"),
  identifierId: msg("Part number"), saleId: msg("Bill"), purchaseOrderId: msg("Purchase order"), referenceId: msg("Source record"), reversalOfId: msg("Reverses entry"),
  createdAt: msg("Added"), updatedAt: msg("Last updated"), paidAt: msg("Paid at"), receivedAt: msg("Received at"), orderedAt: msg("Ordered at"),
  postedAt: msg("Posted at"), voidedAt: msg("Cancelled at"), clientCreatedAt: msg("Recorded on device"), lastMovementAt: msg("Last stock change"), occurredAt: msg("Date"), spentOn: msg("Date"),
  createdBy: msg("Recorded by"), updatedBy: msg("Updated by"), receivedBy: msg("Received by"), postedBy: msg("Posted by"), voidedBy: msg("Cancelled by"),
  changedBy: msg("Changed by"), actorUserId: msg("Person"), userId: msg("Person"), status: msg("Status"), isActive: msg("Active"),
  total: msg("Total"), subtotal: msg("Subtotal"), discountTotal: msg("Discounts"), taxTotal: msg("Tax"), paidTotal: msg("Paid"), costTotal: msg("Cost total"),
  unitCost: msg("Cost each"), landedUnitCost: msg("Landed cost each"), unitPrice: msg("Price each"), lineTotal: msg("Line total"),
  costPrice: msg("Cost price"), retailPrice: msg("Selling price"), wholesalePrice: msg("Wholesale price"), avgCost: msg("Average cost"),
  amount: msg("Amount (Rs)"), orderedTotal: msg("Order total"), goodsTotal: msg("Goods total"), freight: msg("Freight"), discount: msg("Discount"),
  payableTotal: msg("Total payable"),
  refundAmount: msg("Refunded"), creditedAmount: msg("Credited"), debit: msg("Debit"), credit: msg("Credit"), balance: msg("Balance"), runningBalance: msg("Running balance"),
  qty: msg("Qty"), qtyOnHand: msg("In stock"), qtyReserved: msg("Reserved"), balanceAfter: msg("Stock after"), qtyOrdered: msg("Ordered"), qtyReceived: msg("Received"),
  countedQty: msg("Counted quantity"), expectedQty: msg("Expected quantity"), returnedQty: msg("Returned"), unit: msg("Unit"), restock: msg("Returned to stock"),
  reference: msg("Reference"), reason: msg("Reason"), voidReason: msg("Cancellation reason"), memo: msg("Note"), action: msg("Action"), summary: msg("Summary"),
  entryType: msg("Type"), movementType: msg("Type"), referenceType: msg("Source"), priceTier: msg("Price list"), origin: msg("Recorded from"), stockConflict: msg("Sold more than stock"),
  supplierInvoiceNo: msg("Supplier invoice no."), category: msg("Category"), field: msg("Field"), oldValue: msg("Before"), newValue: msg("After"),
  phone: msg("Phone"), email: msg("Email"), address: msg("Address"), city: msg("City"), type: msg("Type"), fullName: msg("Name"), role: msg("Role"),
  creditLimit: msg("Most udhaar allowed"), paymentTermsDays: msg("Days to pay"), registrationNo: msg("Registration number"), year: msg("Year"),
  yearFrom: msg("From year"), yearTo: msg("To year"), engineCode: msg("Engine code"), engineCc: msg("Engine cc"), fuel: msg("Fuel"), transmission: msg("Transmission"),
  alias: msg("Other name"), lang: msg("Language"), kind: msg("Type"), country: msg("Country"), isOem: msg("OEM brand"), isSafetyCritical: msg("Safety-critical part"),
  fitmentType: msg("Fitment type"), conditions: msg("Conditions"), source: msg("Source"), confidence: msg("Confidence"), verifiedAt: msg("Verified at"),
  reviewedBy: msg("Reviewed by"), reviewedAt: msg("Reviewed at"), submittedBy: msg("Submitted by"), submittedAt: msg("Submitted at"),
  barcode: msg("Barcode"), oemNumber: msg("OEM part number"), aftermarketNumber: msg("Aftermarket number"), normalizedNumber: msg("Normalised number"),
  minStock: msg("Minimum"), maxStock: msg("Max stock"), taxRateBps: msg("Tax rate (basis points)"), taxPercent: msg("Sales tax %"), tax: msg("Tax"),
  condition: msg("Condition"), grade: msg("Grade"), variantLabel: msg("Variant label"), isDefault: msg("Default warehouse"), code: msg("Code"), allBranches: msg("All branches"),
  reversed: msg("Reversed"), categoryCode: msg("Vehicle type"), direction: msg("Direction"), evidence: msg("Evidence"), url: msg("Link"), note: msg("Note"),
};

export const DETAIL_VALUES: Record<string, string> = {
  completed: msg("Completed"), voided: msg("Bill cancelled"), draft: msg("Draft"), ordered: msg("Ordered"), partially_received: msg("Partly received"), received: msg("Received"), cancelled: msg("Cancelled"),
  in_transit: msg("On the way"), open: msg("Open"), posted: msg("Posted"), active: msg("Active"), disabled: msg("Disabled"),
  opening_stock: msg("Opening stock"), purchase_receipt: msg("Stock received"), sale: msg("Sale"), customer_return: msg("Customer return"), supplier_return: msg("Supplier return"),
  transfer_in: msg("Transfer in"), transfer_out: msg("Transfer out"), adjustment: msg("Correction"), damage: msg("Damage"), count_correction: msg("Stock correction"), sale_void: msg("Bill cancelled"),
  goods_receipt: msg("Stock received"), purchase_return: msg("Supplier return"), sale_return: msg("Customer return"), payment: msg("Payment"), refund: msg("Refund"), opening_balance: msg("Old balance"),
  manual: msg("Manual entry"), inventory_count: msg("Stock count"), stock_transfer: msg("Stock transfer"), customer_payment: msg("Customer payment"), supplier_payment: msg("Supplier payment"),
  retail: msg("Retail"), wholesale: msg("Wholesale"), online: msg("Online"), offline: msg("Offline"),
  unverified: msg("Unverified"), reviewed: msg("Reviewed"), verified: msg("Verified"), disputed: msg("Disputed"), rejected: msg("Rejected"),
};

export const COST_FIELDS = new Set(["costPrice", "unitCost", "avgCost", "costTotal", "landedUnitCost", "grossProfit", "marginPct"]);
export const RECORD_RELATIONS: Record<string, string> = {
  customerId: "customers", supplierId: "suppliers", productId: "products", partId: "parts", warehouseId: "warehouses", fromWarehouseId: "warehouses", toWarehouseId: "warehouses",
  branchId: "branches", categoryId: "categories", parentId: "categories", brandId: "brands", manufacturerId: "manufacturers", modelId: "vehicles", generationId: "vehicle-generations",
  variantId: "vehicle-variants", methodId: "payment-methods", refundMethodId: "payment-methods", defaultSupplierId: "suppliers", variantOfId: "products", identifierId: "part-identifiers",
  saleId: "sales", purchaseOrderId: "purchases", reversalOfId: "stock-movements",
};
export const MONEY_FIELDS = new Set([...COST_FIELDS, "retailPrice", "wholesalePrice", "unitPrice", "lineTotal", "amount", "total", "subtotal", "paidTotal", "discountTotal", "taxTotal", "orderedTotal", "goodsTotal", "payableTotal", "freight", "discount", "tax", "refundAmount", "creditedAmount", "debit", "credit", "balance", "runningBalance", "creditLimit", "oldValue", "newValue"]);
