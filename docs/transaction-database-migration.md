# Transaction database migration

Transaction now follows API → service → repository → Drizzle → Neon. Product's
HTTP connection and soft-delete behavior are unchanged. Transaction creation uses
an operation-scoped Neon WebSocket pool with the same `DATABASE_URL` because it
requires an interactive transaction. The pool closes after commit or rollback.
Next.js loads `ws` as an external server package so the WebSocket client can
fall back to JavaScript when its optional native `bufferutil` module is absent.

## Apply after SQL review

Review `drizzle/0002_ambiguous_ronan.sql` and the subsequent invoice-counter migrations, then run:

```sh
pnpm db:migrate
```

Verify the existing Product migrations are already recorded in the target
database before applying pending migrations.

Before deploying cash checkout, review `drizzle/0007_cash_checkout.sql` and
apply the pending migrations. The migration adds nullable transaction request
metadata and a unique constraint on `(user_id, idempotency_key)`. Transactions
created previously have null metadata and retain their invoices. The migration
also enforces `products.stock >= 0`. Before applying it, check for existing rows
with `SELECT id, stock FROM products WHERE stock < 0;` and reconcile any negative
values against inventory records.

The new tables are `transactions` and `transaction_items`. Both use generated
UUID primary keys. Items reference both transactions and products with
`ON DELETE RESTRICT`; soft-deleted products remain valid references. Each item
stores its purchased product name, price, quantity, subtotal, and ordering.
Transactions include a nullable `deleted_at`; reads exclude deleted rows. There
is no delete endpoint. `user_id` remains text to preserve legacy and development cashier IDs; User
accounts now have their own database migration and import workflow.

Invoice counters use `lpad(..., 6, '0')`; values above six digits are preserved
without truncation. Invoice counters continue across days and may have gaps after a rollback. Existing
invoices are unchanged. If importing historical counter invoices, advance
`transaction_invoice_seq` above the highest imported counter before accepting
new transactions.

## Existing history

Runtime Transaction code no longer reads `src/server/data/transactions.json`.
That file is retained as a historical import source. Applying the schema migration
alone creates empty transaction tables; it does not import JSON history.

Before switching production traffic, prepare an explicit mapping from each
legacy JSON product ID (including IDs such as `1`, `5`, and `15`) to its actual
UUID in the existing Product table. Do not infer identity from names or silently
create replacement products. For unmatched products, reconcile the mapping
before importing. Soft-deleted Product rows can be referenced by historical
imports. Preserve transaction UUIDs, invoice numbers, cashier snapshots,
timestamps, payment amounts, item order, and all original item snapshot values.
Do not reprice history with today's Product values or import history through the
new creation endpoint. Insert each historical transaction and its mapped items
atomically, then verify record counts and monetary totals against the source.
Back up the original JSON before retiring it.

## Creation API

Authenticated `POST /api/transactions` accepts:

```json
{
  "items": [{ "productId": "existing-product-uuid", "quantity": 2 }],
  "paymentMethod": "cash",
  "paidAmount": 25000
}
```

Cashier ID/name come from the authenticated session. Client product names,
prices, subtotals, totals, invoice numbers, and cashier fields are ignored.
Products must be active and each product may appear only once. Quantities and
money must be integers within PostgreSQL's integer range. Cash must cover the
total; QRIS must equal the total. The server generates a unique invoice using
`INV-YYYYMMDD-000001` (date in Asia/Jakarta, global PostgreSQL sequence). This
legacy creation contract leaves stock unchanged and is used by the development seed.

### Cashier checkout

On wide screens the catalog scrolls within its panel so its top edge stays
aligned with the cart. The cart list scrolls when it fills the space above the
total and Pay button.
Edge shadows show where more items are available above or below the visible list.
Adding a product from the catalog or scanner scrolls the list to the bottom.
On very short viewports the cart can use the page scroll. The Pay button opens a
payment dialog with Cash and QRIS. Cash is selected for a new sale, and the
tender field defaults to the exact cart total. Up to four amounts above the total
are available as shortcuts. The selected amount stays highlighted. Closing the
dialog preserves manual input and selections. Starting a new sale from the
receipt returns focus to product search.

QRIS displays the total and a static image at `public/images/qris.png`. The
bundled image is a non-scannable demo. To use a merchant's QRIS, replace the
image and update its alternative text in the cashier payment modal. Change
`QRIS_IMAGE_PATH` there if the asset path changes. The cashier verifies receipt
and amount manually before confirming. If price, stock, or product availability
changes after the customer pays, resolve the difference or refund manually
before confirming a corrected checkout.

The cashier sends a UUID `idempotencyKey` and the displayed `expectedPrice` for
each item to the same authenticated endpoint.

```json
{
  "idempotencyKey": "3d563fc9-b38f-447e-baa0-08c767ff7dc7",
  "items": [{ "productId": "existing-product-uuid", "quantity": 2, "expectedPrice": 10000 }],
  "paymentMethod": "cash",
  "paidAmount": 25000
}
```

For QRIS, send `"paymentMethod": "qris"` and omit `paidAmount`. The server uses
the locked product total as `paidAmount` and records zero change. The existing
schema already accepts QRIS and requires no new migration.

The server locks active products in ID order, checks all prices and stock
against the locked rows, calculates the total from those prices, and updates
stock and inserts the receipt and item snapshots in one transaction. A successful
request returns the existing Transaction body with HTTP 201. Replaying the same
request and cashier-scoped key returns that receipt, including after subsequent
product edits. Changed prices, insufficient stock, unavailable products, and a
committed key reused with a different request (including a different payment
method) return HTTP 409 with a `message`
and a `details.code`. Price conflicts include current `price` by product ID.
Stock conflicts include `availableStock` by product ID. Reusing a committed key
with revised details includes the original invoice and payment amounts in
`details.transaction`, scoped to the authenticated cashier.

While the cashier page is open, a timeout, failed connection, or uncertain
server response locks the cart and payment details until a manual retry resolves
the outcome. The retry sends the original key and payload. If the transaction
already exists, the cashier sees its receipt. A confirmed price, stock, or
availability conflict unlocks the cart for correction. Stored Phase 2 cash
hashes still support identical retries.
If the page is reloaded or closed before confirmation, check transaction history
before charging again. The cart and pending request are held in page memory.

List/detail responses retain the existing Transaction model, including nested
items without internal item IDs or foreign-key metadata. Search remains a
trimmed, case-insensitive literal substring on invoice number or cashier name.
Pagination/counting runs in PostgreSQL, newest first; items are loaded only for
transactions on the requested page. Historical reads use snapshots without
joining active Products.

### Receipt printing

After checkout, use **Cetak Struk** in the payment success dialog. To reprint
from **Transactions**, select **View** for the invoice and use **Cetak Struk** in
the detail dialog. Both actions use the stored transaction detail, including the
original item names, unit prices, and cashier name. Dates are shown in WIB.
Closing the browser print dialog leaves the transaction available to print again.

The browser layout uses **58 mm** thermal paper with 200 mm pages and a printable
width of 48 mm. Long receipts continue onto additional pages. For a thermal printer,
select matching stock and 100% scale in the print dialog and turn off browser
headers and footers if enabled.
The printer driver controls the available paper sizes and hardware margins.
Use **Save as PDF** to check the layout without a thermal printer.

## Verification

```sh
pnpm exec tsc --noEmit
pnpm lint
pnpm test --runTestsByPath src/server/services/transaction.service.test.ts
```

Service tests mock the repository and cover snapshots, authoritative totals,
invalid/inactive products, quantity and overflow validation, payment validation,
and pagination. After applying SQL to a test database, verify creation and
rollback, foreign-key rejection of hard deletes, pagination/search, and history
after Product edits/soft deletes. The checkout PostgreSQL integration suite
covers cash and QRIS persistence, duplicate receipts, competing carts, price
and stock conflicts, and rollback after a failed detail insert. See
[the test instructions](../tests/README.md).
