# Records API

The management screens at `/manage` and the REST endpoints use the same services,
validation, tenant scope, branch access and role checks. Owners can manage their
shop's records. Admins have the same business controls, but cannot change owners
or other admins. Staff receive the permissions of their assigned role. Shared
catalog records are readable; changes belong to the shop's own catalog.

## Authentication and responses

Use the signed-in session cookie. Mutation requests must include the application's
`Origin` header (or an appropriate same-origin `Sec-Fetch-Site` header). The server
resolves the active shop from the session; a client cannot choose a tenant ID.
Lists and detail responses are private and are not cached.

Success: `{ "data": ... }`. Errors:

```json
{ "error": { "code": "VALIDATION", "message": "...", "fieldErrors": { "name": ["..."] } } }
```

Errors use 401 for missing authentication, 403 for permissions/CSRF, 404 for a
missing or inaccessible record, 409 for a conflicting state or protected reference,
and 422 for invalid input. Messages follow the requester's English/Urdu locale.
Costs are omitted for people without `products.view_cost`. Credentials and tokens
are never included in management responses.

## Routes

| Method | Route | Result |
| --- | --- | --- |
| GET | `/api/v1/resources` | Resources and create/update/delete capabilities for the signed-in role |
| GET | `/api/v1/{resource}` | Searchable, paginated collection |
| POST | `/api/v1/{resource}` | Create a record; 201 on success |
| GET | `/api/v1/{resource}/{id}` | Full record, available controls, named references and related history |
| PATCH / PUT | `/api/v1/{resource}/{id}` | Merge supplied editable fields into the existing record |
| DELETE | `/api/v1/{resource}/{id}` | Archive, cancel, reverse, disable or delete, as described below |
| POST | `/api/v1/{resource}/{id}/{operation}` | Perform a workflow action |
| POST | `/api/v1/{resource}/batch` | Apply an action to a selection in one transaction |

Both PATCH and PUT preserve omitted fields. Clear an optional field explicitly
with an empty string or null, as permitted by its field schema. IDs are UUIDs,
except inventory IDs: `{warehouseId}:{productId}`.

List query parameters: `q` (up to 100 characters), `page` (default 1), `pageSize`
(1–100, default 25), `archived=active|archived|all`, and `status` for resources with
a status. Applicable foreign keys such as `customerId`, `supplierId`, `productId`,
`warehouseId`, `partId`, `modelId`, `generationId`, `variantId`, `purchaseOrderId`,
`saleId`, `brandId`, `categoryId`, `branchId` and `methodId` filter the list.

```json
{ "data": { "rows": [], "page": 1, "pageSize": 25, "hasMore": false } }
```

Detail responses retain the record's fields and provide `controls` and `details`.
`details.fields` contains labeled scalar values and links. `details.sections`
contains items, payments, returns, deliveries, stock movements, accounts and change
history as applicable. Related collections show up to 100 rows and supply `moreHref`
when a filtered collection contains additional records; item sections show up to 200 lines. Cost and history visibility
follow the caller's permissions. These links also work in the management UI.

## Resources and deletion behavior

| Resource | Meaning | DELETE behavior |
| --- | --- | --- |
| `products` | Shop items, prices, stock limits and catalog links | Archive; restore available |
| `parts` | Canonical parts and safety information | Archive; restore available |
| `customers`, `suppliers` | Contacts, credit limits and payment terms | Archive; restore available |
| `customer-vehicles` | A customer's vehicle, variant and number plate | Delete |
| `expenses` | Expense amount, category, date and payment method | Delete, retaining audit history |
| `purchases` | Purchase orders and their items | Cancel an unreceived order |
| `restock` | Deliveries, costs, freight and supplier invoice details | Reverse stock and supplier payable with a reason |
| `inventory` | Quantity for one item at one location | Set quantity to zero with a recorded correction and reason |
| `stock-adjustments` | Manual opening stock, damage and corrections | Append a reversal with a reason |
| `transfers` | Stock moving between locations | Cancel an in-transit transfer and restore source stock |
| `counts` | Shelf counts and counted quantities | Delete an open count; posted counts stay saved |
| `customer-payments`, `supplier-payments` | Payments outside a sale | Cancel with a balancing account entry and reason |
| `categories`, `brands` | Catalog groups and brands | Delete when unused |
| `manufacturers`, `vehicles` | Vehicle makers and models | Delete when protected references permit |
| `vehicle-generations`, `vehicle-variants` | Model generations and engine variants | Delete when protected references permit |
| `part-aliases`, `vehicle-aliases` | Familiar English, Urdu and Roman Urdu names | Delete |
| `part-identifiers` | OEM, aftermarket and supersession numbers | Delete when unused |
| `fitments` | Part-to-vehicle compatibility and review status | Reject with a reason; review history stays saved |
| `branches`, `warehouses`, `payment-methods` | Locations and payment options | Archive, subject to stock/default/active-method protections |
| `sales` | Bills and frozen line/payment details | Void with a reason; reverse stock, payments and credit |
| `team` | Shop memberships | Disable access; history stays saved |
| `sale-returns`, `purchase-returns` | Posted customer/supplier returns | Read and create; posted records stay saved |
| `stock-movements`, `customer-ledger`, `supplier-ledger`, `audit` | Permanent stock, account and change history | Read only |

Closed records cannot be edited into a different business event. Purchase item
changes require an order with no delivery history. Delivery edits are limited to
supplier invoice number and notes; quantity/cost corrections use an undo and a new
delivery. Sale and transfer edits change notes. Editing a manual stock adjustment
reverses the old movement and creates a replacement, returning the new ID. Payment
amount corrections append the account difference. Editing a fitting requires a
fresh review. Posted histories remain append-only.

Workflow operations:

- `restore` for archived records.
- `place` and `receive` for purchase orders. Receive accepts the existing delivery
  schema, including `items: [{purchaseOrderItemId, qty, unitCost}]`, freight and discount.
- `receive` for in-transit transfers; `post` for open stock counts.
- `evidence`, `dispute`, `review` for fittings. Review takes
  `{decision: "reviewed"|"verified"|"rejected"|"reopened", note}`.
- `enable` for disabled team memberships.

Create bills with the existing idempotent `POST /api/v1/sales` endpoint and a unique
`idempotencyKey`. Create sales returns with `saleId`, a reason, `refundMode` of
`cash` or `credit`, optional `refundMethodId`, and
`items: [{saleItemId, qty, restock}]`. Create supplier returns with `supplierId`,
`warehouseId`, a reason and `items: [{productId, qty, unitCost}]`.

`POST /team` invites a person using `{email, role}`. Sending
the invitation email happens after the transaction; `emailSent: false` means a
saved invitation needs resending from Settings → Team. The API never exposes the
invite token. PATCH a membership to change `role` or `status`. Self-disable and
owner/admin role protections also apply to API requests.

## Examples

Amounts are decimal strings in rupees, quantities are whole numbers, and dates
use `YYYY-MM-DD`. Payments and prices use two decimal places. Weighted unit costs
can have four places; display formatting rounds them without changing stored costs.

```js
const send = (path, method, data) => fetch(`/api/v1/${path}`, {
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(data),
}); // Browser fetch supplies Origin automatically.

await send("products", "POST", {
  name: "CG125 brake shoe", retailPrice: "1200", costPrice: "800",
});
await send(`products/${id}`, "PATCH", { minStock: 5 });
await send(`products/${id}`, "DELETE", {});
await send(`products/${id}/restore`, "POST", {});

await send("restock", "POST", {
  supplierId, warehouseId,
  items: [{ productId, qty: 10, unitCost: "800" }],
  freight: "200", discount: "0", supplierInvoiceNo: "SUP-42",
});
await send(`inventory/${warehouseId}:${productId}`, "PATCH", {
  qtyOnHand: 8, notes: "Counted on the shelf",
});
```

## Batch operations

Supply 1–100 IDs. Duplicates are processed once. The whole selection is one
transaction: a missing record, permission failure, insufficient stock or invalid
state rolls back every change. The UI retains the selection and error for retry.

```js
await send("customers/batch", "POST", {
  ids: [firstId, secondId], operation: "archive",
});
await send("customers/batch", "POST", {
  ids: [firstId, secondId], operation: "update", values: { city: "Lahore" },
});
await send("products/batch", "POST", {
  ids: [firstId, secondId], operation: "price",
  values: { field: "retailPrice", mode: "percent", value: "7.5" },
});
await send("sales/batch", "POST", {
  ids: [firstId, secondId], operation: "cancel", reason: "Duplicate bills",
});
```

Supported batch actions are `update`, `price`, `archive`, `restore`, `delete`,
`cancel`, `reverse`, `reject`, `disable`, `enable`, `place`, `receive`, `post` and
`export`, where the resource and role permit. Use the resource's actual deletion
action; for example products use `archive`, while expenses use `delete`.
`price` accepts `retailPrice`, `wholesalePrice` or `costPrice` and a `mode` of
`percent` or `set`. Reasons are required for reversals, fitting rejection and sale
cancellation. Counts must have counted quantities saved before posting.

`export` requires `data.export` and returns a UTF-8 CSV attachment, with formula
injection protection and cost visibility applied. The UI also offers **View
selected**, which opens complete records together at
`/manage/{resource}/selection?ids={comma-separated-ids}`. Selection is limited to
the current page; every page has a select-all checkbox.
