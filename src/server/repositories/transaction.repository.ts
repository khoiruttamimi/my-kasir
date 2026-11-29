import 'server-only';

import { and, asc, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import type { CheckoutConflict, Transaction, TransactionItem } from '@/models/transaction';
import { db } from '@/server/db';
import { withTransactionDatabase } from '@/server/db/transaction';
import { products, transactions, transactionItems } from '@/server/db/schema';
import { ApiError } from '@/utils/api';

type TransactionRow = typeof transactions.$inferSelect;
type ItemRow = typeof transactionItems.$inferSelect;
type ProductRow = typeof products.$inferSelect;
export type TransactionInsert = Omit<typeof transactions.$inferInsert, 'id' | 'createdAt' | 'deletedAt'>;
export type PreparedTransaction = { transaction: TransactionInsert; items: TransactionItem[] };
export type CheckoutIdentity = { key: string; userId: string; requestHash: string; legacyCashHash?: string };

function toTransaction(row: TransactionRow, items: ItemRow[]): Transaction {
  return {
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    subtotal: row.subtotal,
    total: row.total,
    paymentMethod: row.paymentMethod,
    paidAmount: row.paidAmount,
    changeAmount: row.changeAmount,
    userId: row.userId,
    userName: row.userName,
    createdAt: new Date(row.createdAt).toISOString(),
    items: items.map(({ productId, productName, price, quantity, subtotal }) => ({
      productId,
      productName,
      price,
      quantity,
      subtotal,
    })),
  };
}

async function loadItems(rows: TransactionRow[]) {
  if (!rows.length) return [];
  const items = await db
    .select()
    .from(transactionItems)
    .where(
      inArray(
        transactionItems.transactionId,
        rows.map((row) => row.id),
      ),
    )
    .orderBy(asc(transactionItems.position));
  const grouped = new Map<string, ItemRow[]>();
  for (const item of items) {
    const group = grouped.get(item.transactionId) ?? [];
    group.push(item);
    grouped.set(item.transactionId, group);
  }
  return rows.map((row) => toTransaction(row, grouped.get(row.id) ?? []));
}

export async function findTransactions({ page, limit, search }: { page: number; limit: number; search: string }) {
  // strpos preserves literal substring matching, including client '%' and '_' characters.
  const term = search.trim().toLowerCase();
  const where = and(
    isNull(transactions.deletedAt),
    term
      ? or(
          sql`strpos(lower(${transactions.invoiceNumber}), ${term}) > 0`,
          sql`strpos(lower(${transactions.userName}), ${term}) > 0`,
        )
      : undefined,
  );
  const [rows, [{ total }]] = await Promise.all([
    db
      .select()
      .from(transactions)
      .where(where)
      .orderBy(desc(transactions.createdAt), asc(transactions.id))
      .limit(limit)
      .offset((page - 1) * limit),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(transactions)
      .where(where),
  ]);
  return { data: await loadItems(rows), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function findTransactionById(id: string) {
  const rows = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, id), isNull(transactions.deletedAt)))
    .limit(1);
  return (await loadItems(rows))[0] ?? null;
}

export async function insertTransactionWithItems(
  productIds: string[],
  prepare: (currentProducts: ProductRow[]) => PreparedTransaction,
  checkout?: CheckoutIdentity,
) {
  return withTransactionDatabase((database) =>
    database.transaction(
      async (tx) => {
        if (checkout) {
          // Serialize retries before reading the receipt or taking any product locks.
          const scope = JSON.stringify([checkout.userId, checkout.key]);
          await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${scope}, 0))`);
          const [previous] = await tx
            .select()
            .from(transactions)
            .where(and(eq(transactions.userId, checkout.userId), eq(transactions.idempotencyKey, checkout.key)))
            .limit(1);
          if (previous) {
            const matchesLegacyCash =
              checkout.legacyCashHash !== undefined &&
              previous.paymentMethod === 'cash' &&
              previous.requestHash === checkout.legacyCashHash;
            if (previous.requestHash !== checkout.requestHash && !matchesLegacyCash) {
              const { id, invoiceNumber, paymentMethod, total, paidAmount, changeAmount } = previous;
              throw new ApiError('Checkout key already used with a different request', 409, {
                code: 'IDEMPOTENCY_CONFLICT',
                transaction: { id, invoiceNumber, paymentMethod, total, paidAmount, changeAmount },
              } satisfies CheckoutConflict);
            }
            const items = await tx
              .select()
              .from(transactionItems)
              .where(eq(transactionItems.transactionId, previous.id))
              .orderBy(asc(transactionItems.position));
            return toTransaction(previous, items);
          }
        }

        // Use a consistent lock order for overlapping carts. Legacy creation only reads snapshots.
        const currentProducts = await tx
          .select()
          .from(products)
          .where(and(inArray(products.id, productIds), isNull(products.deletedAt)))
          .orderBy(asc(products.id))
          .for(checkout ? 'update' : 'share');
        const prepared = prepare(currentProducts);
        if (checkout) {
          for (const { productId, quantity } of prepared.items) {
            const [updated] = await tx
              .update(products)
              .set({ stock: sql`${products.stock} - ${quantity}`, updatedAt: sql`now()` })
              .where(and(eq(products.id, productId), gte(products.stock, quantity)))
              .returning({ id: products.id });
            if (!updated) throw new Error('Locked product stock could not be updated');
          }
        }
        const [transaction] = await tx
          .insert(transactions)
          .values({ ...prepared.transaction, idempotencyKey: checkout?.key, requestHash: checkout?.requestHash })
          .returning();
        const items = await tx
          .insert(transactionItems)
          .values(
            prepared.items.map((item, position) => ({
              ...item,
              transactionId: transaction.id,
              position,
            })),
          )
          .returning();
        return toTransaction(transaction, items);
      },
      { isolationLevel: 'read committed' },
    ),
  );
}
