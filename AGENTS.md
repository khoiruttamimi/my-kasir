# Coding agent guide

Read [.specify/memory/constitution.md](.specify/memory/constitution.md) for project principles
and governance. This file provides practical repository guidance; preserve the existing architecture.

## Structure and responsibilities

- `src/app/`: Next.js App Router pages/layouts and `api/**/route.ts` HTTP handlers.
  Pages compose feature containers; keep business logic out of route handlers.
- `src/features/`: auth and dashboard features. Each dashboard feature keeps its
  `container.tsx`, components, `api/*.api.ts` request functions, and `hooks/use-*.ts` together.
  Keep feature-local utilities and their unit tests in the feature's `utils/` folder.
  Put tests that exercise a flow across multiple modules in the feature's `flow-tests/` folder.
  Create these folders as needed.
- `src/components/`: reusable UI, including `antd-wrapper`, `pagination-table`, and
  `dashboard-layout`. Reuse Ant Design and the theme in `src/app/layout.tsx`.
- `src/hooks/`, `src/providers/`: shared hooks and providers. Use `use-query-params.ts`
  for URL pagination/search and `query-provider.tsx` for the existing React Query setup.
- `src/models/`, `src/types/`, `src/utils/`: shared domain contracts, response types,
  formatting helpers, and the client `fetcher`/`ApiError` in `src/utils/api.ts`.
- `src/server/services/`: runtime validation and business rules; delegate persistence to
  `src/server/repositories/`. Preserve their `server-only` imports.
- `src/server/db/`: Drizzle schema and Neon connections. `index.ts` uses HTTP;
  `transaction.ts` supplies an operation-scoped WebSocket pool for interactive transactions.
- `drizzle/`: migrations and metadata; `scripts/`: guarded data tools; `docs/`: migration,
  import, and seed instructions; `tests/`: shared test helpers and route contract tests.
  Keep unit tests beside the source they cover as `.test.ts` files. Use `.test.tsx` for tests containing JSX.
  Retained `src/server/data/` JSON is not the runtime store for Product, User, or Transaction.

## Coding and reuse

- Use strict TypeScript, existing models/response types, and `@/*` imports for `src/*`.
  Validate untrusted input at runtime; narrow `unknown` instead of bypassing checks with `any`.
- Follow adjacent code: kebab-case files, `.service.ts`/`.repository.ts`/`.api.ts` suffixes,
  PascalCase components/types, and camelCase values. Keep local import/export patterns.
- Follow `.prettierrc`: two spaces, single quotes, semicolons, 120 columns, bracket spacing,
  and parentheses around arrow parameters. Explain any necessary localized lint suppression.
- Reuse shared UI/helpers before extracting new abstractions. Keep feature-only code local.
  Add explicit client boundaries where interactivity requires them.
- Put server-state requests in feature API modules and React Query hooks. Include request
  parameters in query keys and invalidate affected queries after mutations. Handle loading,
  errors, and pending mutations; preserve URL pagination/search behavior.

## API, persistence, and security

- Keep the flow: route → service → repository → Drizzle → Neon. Never import database code
  into client UI. Preserve endpoint-specific response envelopes, statuses, and serialization.
- Use `readJsonBody` and `apiResponse` from `src/server/utils/api.ts` and the shared `ApiError`
  for expected HTTP failures. Services validate payloads; repositories own queries.
- Protect API handlers with `withAuth` from `src/server/auth/with-auth.ts`. User management
  remains admin-only. UI role checks do not enforce authorization; do not infer new API role
  restrictions from disabled controls.
- Preserve `src/auth.ts` credentials/JWT behavior. Soft-deleted Users cannot log in again,
  but deletion does not revoke existing JWT sessions. Keep bcrypt hashing/comparison and
  password-free public projections (`UserResponse`). Never expose passwords, hashes, or secrets.
- Keep database URLs/secrets server-side and out of logs/source control. Use Drizzle expressions
  or bound SQL parameters; never interpolate untrusted values into SQL text.
- Preserve soft deletes, active-only reads, constraints, and historical snapshots. Transaction
  creation keeps locked Product snapshots, atomic header/items, server-calculated integer totals,
  session-derived cashier identity, database-generated invoices, and atomic stock deductions.
  Preserve stock validation and checkout idempotency. Do not introduce additional stock
  behavior, taxes, discounts, or a User foreign key as incidental cleanup.
- Add reviewed migrations without rewriting applied migrations. Before data work, read
  `docs/transaction-database-migration.md`, `docs/user-database-migration.md`, and
  `docs/development-transaction-seed.md` as applicable. Migration, import, and seed execution
  are explicit database operations, separate from verification; retain existing guards.

## Commands and verification

Run from the repository root using pnpm (declared version: 10.2.1).

| Purpose                 | Command                  |
| ----------------------- | ------------------------ |
| Development server      | `pnpm dev`               |
| Lint                    | `pnpm lint`              |
| Type check              | `pnpm exec tsc --noEmit` |
| Service tests           | `pnpm test`              |
| Production build        | `pnpm build`             |
| Serve built application | `pnpm start`             |

The `.test.ts`/`.test.tsx` suites use Jest with `next/jest`, TypeScript transpilation, and mocked repositories. They do not verify live Neon, route authorization, or browser behavior.

Apply verification proportionally to the scope and risk of the changes:

- For styling, layout, and text-only changes, skip automated tests, type checking, lint, and production build unless necessary. Perform focused visual checks when available.
- For UI component and application logic changes, run relevant tests and targeted lint checks. Run type checking when TypeScript contracts or logic are affected.
- For service and API changes, run relevant tests and add focused regression cases when appropriate.
- Run the full test suite (`pnpm test`) for critical or cross-cutting changes, including checkout, payment, authentication, and database schema changes.
- Run the production build only when necessary to verify routing, bundling, server/client boundaries, or production configuration changes.
- Run full validation before production releases or when explicitly requested.
- Do not automatically run all verification commands after every change.
- Documentation-only edits require consistency and scope checks only.

Document database/manual checks and any verification limits separately. Report existing failures rather than disabling checks. Clearly report which verification commands were run and which were skipped.

## Scope of changes

Inspect affected code and documentation before editing. Make the smallest coherent change that
fulfills the request; preserve unrelated work, contracts, dependencies, and configuration. Avoid
unrelated formatting, architecture changes, speculative abstractions, or dependency additions.
Ask when an important architectural/security decision is unresolved. Summarize what changed,
what was checked, and any remaining limits; do not claim checks that were not run.

## Communication Language

- Use Indonesian for all communication with the user.
- Use Indonesian when providing explanations, asking questions, requesting clarification, and summarizing work results.
- Retain technical terms in English if they are more commonly used in that form.
- Continue to use English for source code, code comments, commit messages, and project documentation.
