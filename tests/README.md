# Tests

Unit tests live beside their source as `*.test.ts`. Use `*.test.tsx` when the test itself contains JSX.
Keep feature-local utilities and their unit tests in the feature's `utils/` folder.
Feature tests that exercise a flow across multiple modules live in that feature's `flow-tests/` folder.
Prioritize business rules and regression-prone behavior; not every source file needs a test.
Do not place test files in `src/app/`. Existing mocked route contract checks live in this directory.

Run all current tests from the repository root:

```sh
pnpm test
```

Run one file:

```sh
pnpm test --runTestsByPath src/server/services/product.service.test.ts
```

Run continuously during development with `pnpm test:watch`. Use `pnpm test --runInBand` for serial execution.

Tests use Jest with `next/jest` to transform TypeScript/TSX and resolve Next.js assets, plus the `@/` alias.
The configuration discovers `.test.ts` and `.test.tsx` files in `src/` and `tests/`, excluding `src/app/`.
Type-check test code with `pnpm exec tsc --noEmit`; the Jest transform alone does not type-check it.

The default environment is `node` for service and API contract tests. React component tests opt into
`jsdom` with a `/** @jest-environment jsdom */` docblock and use React Testing Library.
Import `@testing-library/jest-dom/jest-globals` in DOM test files for matchers such as `toBeInTheDocument()`.
`src/components/pagination-table/index.test.tsx` exercises a real component render and page selection.

`helpers/load-source.ts` transpiles real source and substitutes explicit dependencies, preserving
isolated service, repository, client, and form checks without a live database or Next authentication.
Its generic export type is a boundary for dynamically evaluated modules, not runtime validation of mocks.
The existing Product form harness simulates hooks and element trees; it does not render a real browser or Ant Design.
These checks do not prove live Neon constraints, transaction rollback/concurrency, real authentication,
or browser behavior. No migration, seed, or import is executed by this suite.

## Checkout PostgreSQL integration

Provision a disposable Neon branch or PostgreSQL database with the reviewed
Drizzle migrations applied as a separate step. Set the explicit test connection
and run:

```sh
MYKASIR_CHECKOUT_TEST_DATABASE_URL="$DISPOSABLE_DATABASE_URL" \
  pnpm test --runInBand --runTestsByPath tests/cash-checkout.integration.test.ts
```

The suite inserts and cleans up its own fixture products and transactions. It is
skipped unless `MYKASIR_CHECKOUT_TEST_DATABASE_URL` is set. For a loopback
PostgreSQL instance exposed through a local WebSocket-to-TCP bridge, also set
`MYKASIR_CHECKOUT_TEST_WS_PROXY` to the bridge's `host:port`. The suite exercises
the real transaction service, repository, and PostgreSQL statements for cash and
QRIS, including transactions on independent connections. Authentication and UI behavior are
covered separately by the route contract and jsdom suites.
