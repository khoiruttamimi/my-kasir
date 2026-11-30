# My Kasir

My Kasir is a point-of-sale application for recording in-store sales, managing products and stock,
and reviewing transaction history.

## Features

- **Cashier workspace** with product search by name or code, barcode lookup, category filters,
  stock-aware cart quantities, and a fullscreen mode. On phones, the dashboard sidebar closes after a menu selection.
- **Cash and QRIS checkout** with cash tender and change calculation, server-side price and stock checks,
  and safeguards against duplicate sales on retry.
- **Transaction history and receipts** with invoice and cashier search, saved item prices and names,
  and browser printing on 58 mm thermal paper. Select **Cetak Struk** in the payment success dialog
  or open the invoice via **Transactions → View** to reprint. Receipts show transaction times in WIB.
- **Product and user management** with manual or generated product codes, stock updates, and admin-only
  account changes. Guests can view the user list and open account forms with saving disabled.

QRIS displays a static code. The cashier checks that the payment has arrived and that the amount is correct
before confirming the sale. The bundled image is for demonstration only.
See [QRIS setup and checkout behavior](docs/transaction-database-migration.md#cashier-checkout).

## Local development

Use Node.js 22 or 24, pnpm 10.2.1, and a Neon PostgreSQL development database.

1. Install dependencies from the repository root.

   ```bash
   pnpm install --frozen-lockfile
   ```

2. Create a `.env` file in the repository root. Use the connection string for your development database
   and generate an auth secret with `openssl rand -base64 32`.

   ```dotenv
   DATABASE_URL="postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require"
   AUTH_SECRET="replace-with-a-generated-secret"
   AUTH_TRUST_HOST=true
   ```

3. Review the checked-in SQL and apply the migrations to your development database.
   See the [database migration notes](docs/transaction-database-migration.md#apply-after-sql-review).

   ```bash
   pnpm db:migrate
   ```

4. Make sure the database contains an account you can sign in with. A fresh database has an empty users table.
   To load existing accounts into an empty development database, follow the
   [guarded user import](docs/user-database-migration.md#import-existing-accounts-before-switching-traffic).

5. Start the development server and open [http://localhost:3000](http://localhost:3000). The homepage shows the sign-in form and opens the cashier workspace after sign-in.

   ```bash
   pnpm dev
   ```

Set `SITE_URL` to the public HTTPS origin in the production environment to set the canonical homepage URL and the Open Graph URL.

## Checks and build

| Command                  | Purpose                    |
| ------------------------ | -------------------------- |
| `pnpm lint`              | Run ESLint                 |
| `pnpm exec tsc --noEmit` | Check TypeScript types     |
| `pnpm test`              | Run the Jest suite         |
| `pnpm test:watch`        | Run Jest in watch mode     |
| `pnpm build`             | Build for production       |
| `pnpm start`             | Serve the production build |

For focused test runs and optional PostgreSQL checkout integration tests, see the [test guide](tests/README.md).

## Project layout

The app uses Next.js App Router, React, TypeScript, Ant Design, TanStack Query, and Auth.js.
Drizzle accesses Neon PostgreSQL. The Next.js API handlers delegate validation and business rules to services,
and repositories own the database queries.

| Path              | Contents                                                      |
| ----------------- | ------------------------------------------------------------- |
| `src/app/`        | Pages, layouts, and HTTP handlers                             |
| `src/features/`   | Cashier, products, transactions, users, and authentication UI |
| `src/components/` | Shared dashboard layout, receipt printing, and UI components  |
| `src/server/`     | Services, repositories, and database schema and connections   |
| `drizzle/`        | SQL migrations and metadata                                   |
| `scripts/`        | Guarded development import and seed tools                     |
| `tests/`          | API contracts, shared test helpers, and integration tests     |

## More documentation

- [Transaction storage, checkout, and receipt printing](docs/transaction-database-migration.md)
- [Product codes and barcode lookup](docs/product-code-management.md)
- [User migration and account import](docs/user-database-migration.md)
- [Development transaction seed](docs/development-transaction-seed.md)
