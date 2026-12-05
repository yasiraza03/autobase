import { msg } from "@/i18n/msg";
import type { Permission } from "@/server/permissions";

export type ManageField = {
  key: string;
  label: string;
  type?: "text" | "textarea" | "number" | "money" | "date" | "email" | "tel" | "checkbox" | "items";
  required?: boolean;
  relation?: string;
  choices?: { value: string; label: string }[];
  initial?: string | number | boolean;
  createOnly?: boolean;
  editOnly?: boolean;
  advanced?: boolean;
  permission?: Permission;
};
export type ManageResource = {
  key: string;
  label: string;
  description: string;
  read: Permission;
  write: Permission;
  remove?: Permission;
  removal?: "archive" | "delete" | "cancel" | "reverse" | "reject" | "disable";
  fields: ManageField[];
  columns: string[];
  display: string;
  group: "shop" | "stock" | "catalog" | "settings";
  createHref?: string;
  detailHref?: string;
  readOnly?: boolean;
};

const name: ManageField = { key: "name", label: msg("Name"), required: true };
const notes: ManageField = { key: "notes", label: msg("Notes"), type: "textarea", advanced: true };
const active: ManageField = { key: "isActive", label: msg("Active"), type: "checkbox", initial: true, editOnly: true, advanced: true };
const amount: ManageField = { key: "amount", label: msg("Amount (Rs)"), type: "money", required: true };
const method: ManageField = { key: "methodId", label: msg("Paid by"), relation: "payment-methods", required: true };
const warehouse: ManageField = { key: "warehouseId", label: msg("Store / godown"), relation: "warehouses", required: true };
const product: ManageField = { key: "productId", label: msg("Item"), relation: "products", required: true };
const qty: ManageField = { key: "qty", label: msg("Qty"), type: "number", initial: 1, required: true };
const cost: ManageField = { key: "unitCost", label: msg("Cost each"), type: "money", required: true, initial: "0", permission: "products.view_cost" };
const supplier: ManageField = { key: "supplierId", label: msg("Supplier"), relation: "suppliers", required: true };
const items: ManageField = { key: "items", label: msg("Items"), type: "items", required: true };
const years: ManageField[] = [{ key: "yearFrom", label: msg("From year"), type: "number" }, { key: "yearTo", label: msg("To year"), type: "number" }];
const languages = [{ value: "en", label: msg("English") }, { value: "ur", label: msg("Urdu") }, { value: "roman_ur", label: msg("Roman Urdu") }];
const contact: ManageField[] = [
  name, { key: "phone", label: msg("Mobile number"), type: "tel" },
  { key: "email", label: msg("Email"), type: "email", advanced: true },
  { key: "city", label: msg("City"), advanced: true }, { key: "address", label: msg("Address"), type: "textarea", advanced: true },
  { key: "creditLimit", label: msg("Most udhaar allowed"), type: "money", advanced: true },
  { key: "paymentTermsDays", label: msg("Days to pay"), type: "number", initial: 0, advanced: true },
  { key: "openingBalance", label: msg("Old balance"), type: "money", createOnly: true, advanced: true }, notes, active,
];

export const MANAGE_RESOURCES: ManageResource[] = [
  { key: "audit", label: msg("Audit log"), description: msg("Who did what, and when. Entries are append-only and can't be edited or deleted."), read: "audit.view", write: "settings.manage", readOnly: true, display: "createdAt", group: "settings", columns: ["createdAt", "actorName", "action", "summary"], fields: [] },
  { key: "stock-movements", label: msg("Stock history"), description: msg("Every stock change, its source, quantity, location and person."), read: "inventory.view", write: "inventory.adjust", readOnly: true, display: "createdAt", group: "stock", columns: ["createdAt", "productId", "warehouseId", "movementType", "qty", "balanceAfter"], fields: [] },
  { key: "sale-returns", label: msg("Sales returns"), description: msg("Returned items, refunds and customer credit."), read: "sales.view", write: "sales.return", readOnly: true, createHref: "/sales", display: "number", group: "shop", columns: ["number", "saleId", "total", "createdAt"], fields: [] },
  { key: "purchase-returns", label: msg("Supplier returns"), description: msg("Items returned to suppliers and account corrections."), read: "purchases.view", write: "purchases.manage", readOnly: true, createHref: "/purchases/returns/new", display: "number", group: "stock", columns: ["number", "supplierId", "total", "createdAt"], fields: [] },
  { key: "customer-ledger", label: msg("Customer account history"), description: msg("Bills, payments and corrections kept in date order."), read: "customers.view", write: "customers.collect", readOnly: true, display: "occurredAt", group: "shop", columns: ["occurredAt", "customerId", "entryType", "debit", "credit", "memo"], fields: [] },
  { key: "supplier-ledger", label: msg("Supplier account history"), description: msg("Purchases, payments and corrections kept in date order."), read: "suppliers.view", write: "suppliers.pay", readOnly: true, display: "occurredAt", group: "stock", columns: ["occurredAt", "supplierId", "entryType", "debit", "credit", "memo"], fields: [] },
  { key: "products", label: msg("Items & prices"), description: msg("Add, edit, archive and restore the items you sell."), read: "products.view", write: "products.manage", removal: "archive", display: "name", group: "shop", detailHref: "/products/", columns: ["name", "sku", "retailPrice", "isActive"], fields: [
    { ...name, label: msg("Item name") }, { key: "retailPrice", label: msg("Selling price"), type: "money", required: true },
    { key: "costPrice", label: msg("Cost price"), type: "money", initial: "0", permission: "products.view_cost" },
    { key: "sku", label: msg("Item code (SKU)"), advanced: true },
    { key: "wholesalePrice", label: msg("Wholesale price"), type: "money", advanced: true },
    { key: "barcode", label: msg("Barcode"), advanced: true },
    { key: "partId", label: msg("Canonical part"), relation: "parts", advanced: true },
    { key: "brandId", label: msg("Brand"), relation: "brands", advanced: true },
    { key: "categoryId", label: msg("Category"), relation: "categories", advanced: true },
    { key: "oemNumber", label: msg("OEM part number"), advanced: true }, { key: "aftermarketNumber", label: msg("Aftermarket number"), advanced: true },
    { key: "unit", label: msg("Unit"), initial: "pcs", advanced: true },
    { key: "minStock", label: msg("Minimum"), type: "number", initial: 0, advanced: true }, { key: "maxStock", label: msg("Max stock"), type: "number", advanced: true },
    { key: "taxPercent", label: msg("Sales tax %"), type: "number", initial: 0, advanced: true },
    { key: "defaultSupplierId", label: msg("Usual supplier"), relation: "suppliers", advanced: true },
    { key: "manufacturer", label: msg("Manufacturer / origin"), advanced: true },
    { key: "condition", label: msg("Condition"), initial: "new", advanced: true, choices: [{ value: "new", label: msg("New") }, { value: "used", label: msg("Used") }, { value: "refurbished", label: msg("Refurbished") }] },
    { key: "grade", label: msg("Quality grade"), initial: "unknown", advanced: true, choices: [{ value: "genuine", label: msg("Genuine") }, { value: "oem", label: "OEM" }, { value: "aftermarket_premium", label: msg("Premium aftermarket") }, { value: "aftermarket_standard", label: msg("Standard aftermarket") }, { value: "local", label: msg("Local") }, { value: "unknown", label: msg("Unknown") }] },
    { key: "variantOfId", label: msg("Parent item"), relation: "products", advanced: true }, { key: "variantLabel", label: msg("Variant name"), advanced: true },
    { key: "description", label: msg("Description"), type: "textarea", advanced: true }, active,
  ] },
  { key: "customers", label: msg("Customers & credit"), description: msg("Manage customer details and keep their account history."), read: "customers.view", write: "customers.manage", removal: "archive", display: "name", group: "shop", detailHref: "/customers/", columns: ["name", "phone", "city", "isActive"], fields: [...contact, { key: "customerType", label: msg("Type"), initial: "retail", advanced: true, choices: [{ value: "retail", label: msg("Retail customer") }, { value: "mechanic", label: msg("Mechanic") }, { value: "workshop", label: msg("Workshop") }, { value: "wholesale", label: msg("Wholesale") }, { value: "fleet", label: msg("Fleet") }] }] },
  { key: "suppliers", label: msg("Suppliers"), description: msg("Manage suppliers, their contact details and payment terms."), read: "suppliers.view", write: "suppliers.manage", removal: "archive", display: "name", group: "shop", detailHref: "/suppliers/", columns: ["name", "phone", "city", "isActive"], fields: [...contact,
    { key: "supplierType", label: msg("Type"), initial: "distributor", advanced: true, choices: [{ value: "manufacturer", label: msg("Manufacturer") }, { value: "importer", label: msg("Importer") }, { value: "distributor", label: msg("Distributor") }, { value: "wholesaler", label: msg("Wholesaler") }, { value: "local_market", label: msg("Local market") }, { value: "other", label: msg("Other") }] },
    { key: "verificationStatus", label: msg("Verification"), initial: "unverified", advanced: true, choices: [{ value: "unverified", label: msg("Unverified") }, { value: "verified", label: msg("Verified") }] },
  ] },
  { key: "expenses", label: msg("Expenses"), description: msg("Add, correct or remove shop expenses."), read: "expenses.manage", write: "expenses.manage", display: "category", group: "shop", columns: ["spentOn", "category", "amount", "notes"], fields: [
    amount, { key: "spentOn", label: msg("Date"), type: "date", required: true },
    { key: "category", label: msg("What for"), required: true, choices: ["Rent", "Salaries", "Utilities", "Transport", "Shop supplies", "Repairs", "Marketing", "Fees & taxes", "Other"].map((value) => ({ value, label: value })) }, { ...method, required: false }, notes,
  ] },
  { key: "customer-vehicles", label: msg("Customer vehicles"), description: msg("Add and update a customer's vehicle and number plate."), read: "customers.view", write: "customers.manage", display: "description", group: "shop", columns: ["customerId", "description", "registrationNo", "year"], fields: [
    { key: "customerId", label: msg("Customer"), relation: "customers", required: true }, { key: "description", label: msg("Vehicle description"), required: true },
    { key: "registrationNo", label: msg("Number plate") }, { key: "year", label: msg("Year"), type: "number" }, { key: "variantId", label: msg("Vehicle variant"), relation: "vehicle-variants", advanced: true },
  ] },
  ...(["customer", "supplier"] as const).map((kind): ManageResource => ({ key: `${kind}-payments`, label: kind === "customer" ? msg("Customer payments") : msg("Supplier payments"), description: msg("Record, correct or cancel a payment. Account balances follow every correction."), read: kind === "customer" ? "customers.view" : "suppliers.view", write: kind === "customer" ? "customers.collect" : "suppliers.pay", removal: "reverse", display: "number", group: "shop", columns: ["number", `${kind}Id`, "amount", kind === "customer" ? "receivedAt" : "paidAt"], fields: [
    { key: `${kind}Id`, label: kind === "customer" ? msg("Customer") : msg("Supplier"), relation: `${kind}s`, required: true, createOnly: true }, amount, method,
    { key: "reference", label: msg("Reference (optional)") }, notes,
  ] })),
  { key: "purchases", label: msg("Purchases"), description: msg("Create and edit unreceived orders, receive deliveries or cancel an order."), read: "purchases.view", write: "purchases.manage", removal: "cancel", display: "number", group: "stock", detailHref: "/purchases/", columns: ["number", "supplierId", "status", "orderedTotal"], fields: [
    supplier, warehouse, { key: "expectedAt", label: msg("Expected delivery"), type: "date" },
    { key: "status", label: msg("Status"), choices: [{ value: "draft", label: msg("Draft") }, { value: "ordered", label: msg("Ordered") }], initial: "ordered" }, items, notes,
  ] },
  { key: "restock", label: msg("Restock"), description: msg("Record a delivery from a supplier. Stock and the supplier's account update together."), read: "purchases.view", write: "purchases.manage", removal: "reverse", display: "number", group: "stock", detailHref: "/purchases/receipts/", columns: ["number", "supplierId", "warehouseId", "payableTotal"], fields: [
    { ...supplier, createOnly: true }, { ...warehouse, createOnly: true }, { ...items, createOnly: true },
    { key: "supplierInvoiceNo", label: msg("Supplier invoice no.") },
    { key: "freight", label: msg("Freight"), type: "money", initial: "0", createOnly: true }, { key: "discount", label: msg("Discount"), type: "money", initial: "0", createOnly: true }, notes,
  ] },
  { key: "inventory", label: msg("Inventory"), description: msg("Set the counted quantity for each item and store. Every correction is saved in stock history."), read: "inventory.view", write: "inventory.adjust", removal: "reverse", display: "productId", group: "stock", columns: ["productId", "warehouseId", "qtyOnHand", "avgCost"], fields: [
    { ...warehouse, createOnly: true }, { ...product, createOnly: true }, { key: "qtyOnHand", label: msg("Counted quantity"), type: "number", required: true, initial: 0 }, { ...cost, createOnly: true }, { ...notes, required: true, advanced: false },
  ] },
  { key: "stock-adjustments", label: msg("Stock corrections"), description: msg("Correct opening stock, damage or other stock changes. Undo keeps the original history."), read: "inventory.view", write: "inventory.adjust", removal: "reverse", display: "productId", group: "stock", columns: ["productId", "warehouseId", "qty", "movementType"], fields: [
    warehouse, product, { key: "type", label: msg("Type"), choices: [{ value: "opening_stock", label: msg("Opening stock") }, { value: "adjustment", label: msg("Correction") }, { value: "damage", label: msg("Damage") }], initial: "adjustment", required: true },
    { key: "direction", label: msg("Direction"), choices: [{ value: "in", label: msg("Stock in") }, { value: "out", label: msg("Stock out") }], initial: "in" }, qty, cost, { ...notes, required: true, advanced: false },
  ] },
  { key: "transfers", label: msg("Stock transfers"), description: msg("Move stock between stores, receive it at the destination or cancel it."), read: "inventory.view", write: "inventory.transfer", removal: "cancel", display: "number", group: "stock", detailHref: "/inventory/transfers/", columns: ["number", "fromWarehouseId", "toWarehouseId", "status"], fields: [
    { ...warehouse, key: "fromWarehouseId", label: msg("From warehouse"), createOnly: true }, { ...warehouse, key: "toWarehouseId", label: msg("To warehouse"), createOnly: true }, { ...items, createOnly: true }, notes,
  ] },
  { key: "counts", label: msg("Stock counts"), description: msg("Start a count, save counted quantities, then post the correction."), read: "inventory.view", write: "inventory.count", display: "number", group: "stock", detailHref: "/inventory/counts/", columns: ["number", "warehouseId", "status", "createdAt"], fields: [{ ...warehouse, createOnly: true }, notes] },
  { key: "parts", label: msg("Parts"), description: msg("Manage part names, descriptions and safety information."), read: "catalog.view", write: "catalog.manage", removal: "archive", display: "name", group: "catalog", detailHref: "/parts/", columns: ["name", "categoryId", "isSafetyCritical", "isActive"], fields: [name,
    { key: "categoryId", label: msg("Category"), relation: "categories" }, { key: "description", label: msg("Description"), type: "textarea" }, { key: "isSafetyCritical", label: msg("Safety-critical part"), type: "checkbox" }, active,
  ] },
  { key: "categories", label: msg("Categories"), description: msg("Organise parts and items into groups."), read: "catalog.view", write: "catalog.manage", display: "name", group: "catalog", columns: ["name", "parentId"], fields: [name, { key: "parentId", label: msg("Parent category"), relation: "categories" }] },
  { key: "brands", label: msg("Brands"), description: msg("Manage the brands used on parts and items."), read: "catalog.view", write: "catalog.manage", display: "name", group: "catalog", columns: ["name", "country", "isOem"], fields: [name, { key: "country", label: msg("Country") }, { key: "isOem", label: msg("OEM brand"), type: "checkbox" }] },
  { key: "manufacturers", label: msg("Vehicle makers"), description: msg("Manage vehicle makers and their models."), read: "catalog.view", write: "catalog.manage", display: "name", group: "catalog", columns: ["name", "country"], fields: [name, { key: "country", label: msg("Country") }] },
  { key: "vehicles", label: msg("Vehicles"), description: msg("Manage vehicle models, generations and engine variants."), read: "catalog.view", write: "catalog.manage", display: "name", group: "catalog", detailHref: "/parts/vehicles/", columns: ["name", "manufacturerId", "categoryCode"], fields: [
    { key: "manufacturerId", label: msg("Manufacturer"), relation: "manufacturers", required: true }, name,
    { key: "categoryCode", label: msg("Type"), choices: [{ value: "motorcycle", label: msg("Motorcycle") }, { value: "car", label: msg("Car") }, { value: "rickshaw", label: msg("Rickshaw / loader") }, { value: "commercial", label: msg("Pickup, van & truck") }, { value: "tractor", label: msg("Tractor") }], required: true },
  ] },
  { key: "vehicle-generations", label: msg("Vehicle generations"), description: msg("Manage model generations and their year ranges."), read: "catalog.view", write: "catalog.manage", display: "name", group: "catalog", columns: ["name", "modelId", "yearFrom", "yearTo"], fields: [{ key: "modelId", label: msg("Model"), relation: "vehicles", required: true }, name, ...years, notes] },
  { key: "vehicle-variants", label: msg("Vehicle variants"), description: msg("Manage engine, fuel and transmission variants."), read: "catalog.view", write: "catalog.manage", display: "name", group: "catalog", columns: ["name", "generationId", "engineCode", "engineCc"], fields: [
    { key: "generationId", label: msg("Generation"), relation: "vehicle-generations", required: true }, name, { key: "engineCode", label: msg("Engine code") }, { key: "engineCc", label: msg("Engine cc"), type: "number" },
    { key: "fuel", label: msg("Fuel") }, { key: "transmission", label: msg("Transmission") }, ...years, notes,
  ] },
  ...(["part", "vehicle"] as const).map((kind): ManageResource => ({ key: `${kind}-aliases`, label: kind === "part" ? msg("Other part names") : msg("Other vehicle names"), description: msg("Add familiar names in English, Urdu or Roman Urdu."), read: "catalog.view", write: "catalog.manage", display: "alias", group: "catalog", columns: ["alias", kind === "part" ? "partId" : "modelId", "lang"], fields: [
    { key: kind === "part" ? "partId" : "modelId", label: kind === "part" ? msg("Part") : msg("Model"), relation: kind === "part" ? "parts" : "vehicles", required: true },
    { key: "alias", label: msg("Other name"), required: true }, { key: "lang", label: msg("Language"), choices: languages, initial: "en" },
  ] })),
  { key: "part-identifiers", label: msg("Part numbers"), description: msg("Manage OEM, aftermarket and replacement part numbers."), read: "catalog.view", write: "catalog.manage", display: "number", group: "catalog", columns: ["number", "partId", "kind", "brandId"], fields: [
    { key: "partId", label: msg("Part"), relation: "parts", required: true }, { key: "number", label: msg("Part number"), required: true },
    { key: "kind", label: msg("Type"), choices: [{ value: "oem", label: "OEM" }, { value: "aftermarket", label: msg("Aftermarket") }, { value: "supersession", label: msg("Supersession") }], initial: "oem" },
    { key: "brandId", label: msg("Brand"), relation: "brands" }, notes,
  ] },
  { key: "fitments", label: msg("Part fittings"), description: msg("Manage which parts fit each vehicle. Changes need a fresh review."), read: "catalog.view", write: "fitment.submit", remove: "fitment.review", removal: "reject", display: "partId", group: "catalog", detailHref: "/parts/fitment/", columns: ["partId", "variantId", "fitmentType", "status"], fields: [
    { key: "partId", label: msg("Part"), relation: "parts", required: true }, { key: "variantId", label: msg("Vehicle variant"), relation: "vehicle-variants", required: true },
    { key: "fitmentType", label: msg("Fitment type"), choices: [{ value: "direct", label: msg("Direct fit") }, { value: "conditional", label: msg("Conditional fit") }, { value: "requires_modification", label: msg("Requires modification") }, { value: "similar_unverified", label: msg("Similar, unverified") }], initial: "direct", required: true },
    ...years, { key: "conditions", label: msg("Conditions"), type: "textarea" }, { key: "identifierId", label: msg("Part number"), relation: "part-identifiers", advanced: true }, { key: "brandId", label: msg("Brand"), relation: "brands", advanced: true }, { key: "engineCode", label: msg("Engine code"), advanced: true }, notes,
  ] },
  { key: "branches", label: msg("Branches"), description: msg("Manage shop branches and contact details."), read: "settings.manage", write: "settings.manage", removal: "archive", display: "name", group: "settings", columns: ["name", "address", "phone", "isActive"], fields: [name, { key: "code", label: msg("Code") }, { key: "address", label: msg("Address") }, { key: "phone", label: msg("Phone"), type: "tel" }, active] },
  { key: "warehouses", label: msg("Stores & godowns"), description: msg("Manage stock locations. Empty a location before archiving it."), read: "inventory.view", write: "settings.manage", removal: "archive", display: "name", group: "settings", columns: ["name", "branchId", "isDefault", "isActive"], fields: [name, { key: "branchId", label: msg("Branch"), relation: "branches", required: true, createOnly: true }, { key: "code", label: msg("Code") }, { key: "isDefault", label: msg("Default warehouse"), type: "checkbox", editOnly: true }, active] },
  { key: "payment-methods", label: msg("Payment methods"), description: msg("Manage cash, bank and mobile payment options."), read: "customers.view", write: "settings.manage", removal: "archive", display: "name", group: "settings", columns: ["name", "kind", "isActive"], fields: [name,
    { key: "kind", label: msg("Type"), choices: [{ value: "cash", label: msg("Cash") }, { value: "bank", label: msg("Bank transfer") }, { value: "wallet", label: msg("Mobile wallet") }, { value: "card", label: msg("Card") }, { value: "cheque", label: msg("Cheque") }, { value: "other", label: msg("Other") }], required: true }, active,
  ] },
  { key: "sales", label: msg("Past sales"), description: msg("View bills, correct notes or cancel a mistaken sale."), read: "sales.view", write: "sales.create", remove: "sales.void", removal: "cancel", display: "number", group: "shop", createHref: "/pos", detailHref: "/sales/", columns: ["number", "customerId", "total", "status"], fields: [notes] },
  { key: "team", label: msg("Team"), description: msg("Invite staff, change their role or disable access to this shop."), read: "team.manage", write: "team.manage", removal: "disable", display: "fullName", group: "settings", createHref: "/settings/team", detailHref: "/settings/team", columns: ["fullName", "email", "role", "status"], fields: [
    { key: "role", label: msg("Role"), required: true, choices: [{ value: "owner", label: msg("Owner") }, { value: "admin", label: msg("Admin") }, { value: "manager", label: msg("Manager") }, { value: "inventory_manager", label: msg("Stock manager") }, { value: "salesperson", label: msg("Salesperson") }, { value: "cashier", label: msg("Cashier") }, { value: "accountant", label: msg("Accountant") }, { value: "viewer", label: msg("View only") }] },
    { key: "status", label: msg("Status"), choices: [{ value: "active", label: msg("Active") }, { value: "disabled", label: msg("Disabled") }], required: true },
  ] },
];

export function manageResource(key: string): ManageResource | undefined {
  return MANAGE_RESOURCES.find((r) => r.key === key);
}
