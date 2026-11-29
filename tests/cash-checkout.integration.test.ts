import { createHash, randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, test } from '@jest/globals';
import { neonConfig } from '@neondatabase/serverless';
import { and, eq, inArray } from 'drizzle-orm';
import type { CheckoutRequest } from '@/models/transaction';
import { products, transactions, transactionItems } from '@/server/db/schema';
import { withTransactionDatabase } from '@/server/db/transaction';
import { insertTransactionWithItems } from '@/server/repositories/transaction.repository';
import { createTransaction } from '@/server/services/transaction.service';

jest.mock('server-only', () => ({}));
// All checkout persistence and assertions use the interactive PostgreSQL connection.
jest.mock('@/server/db', () => ({}));

const testDatabaseUrl = process.env.MYKASIR_CHECKOUT_TEST_DATABASE_URL;
const describeDatabase = testDatabaseUrl ? describe : describe.skip;

describeDatabase('cash and QRIS checkout against disposable PostgreSQL', () => {
  const cashier = { id: `checkout-test-${randomUUID()}`, name: 'Checkout test cashier' };
  const productIds: string[] = [];
  const originalUrl = process.env.DATABASE_URL;
  const originalProxy = neonConfig.wsProxy;
  const originalSecureWebSocket = neonConfig.useSecureWebSocket;
  const originalPipelineConnect = neonConfig.pipelineConnect;

  beforeAll(() => {
    process.env.DATABASE_URL = testDatabaseUrl;
    const proxy = process.env.MYKASIR_CHECKOUT_TEST_WS_PROXY;
    if (proxy) {
      neonConfig.wsProxy = proxy;
      neonConfig.useSecureWebSocket = false;
      neonConfig.pipelineConnect = false;
    }
  });

  afterEach(async () => {
    await withTransactionDatabase((database) =>
      database.transaction(async (tx) => {
        const owned = await tx
          .select({ id: transactions.id })
          .from(transactions)
          .where(eq(transactions.userId, cashier.id));
        if (owned.length) {
          await tx.delete(transactionItems).where(
            inArray(
              transactionItems.transactionId,
              owned.map(({ id }) => id),
            ),
          );
          await tx.delete(transactions).where(eq(transactions.userId, cashier.id));
        }
        if (productIds.length) await tx.delete(products).where(inArray(products.id, productIds));
      }),
    );
    productIds.length = 0;
  });

  afterAll(() => {
    if (originalUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalUrl;
    neonConfig.wsProxy = originalProxy;
    neonConfig.useSecureWebSocket = originalSecureWebSocket;
    neonConfig.pipelineConnect = originalPipelineConnect;
  });

  async function createProduct(stock: number, price = 12000) {
    const id = randomUUID();
    productIds.push(id);
    await withTransactionDatabase((database) =>
      database.insert(products).values({ id, name: 'Test coffee', category: 'Test', price, stock }),
    );
    return id;
  }

  function request(
    productId: string,
    quantity = 2,
    paymentMethod: CheckoutRequest['paymentMethod'] = 'cash',
  ): CheckoutRequest {
    const payload = {
      idempotencyKey: randomUUID(),
      items: [{ productId, quantity, expectedPrice: 12000 }],
    };
    return paymentMethod === 'cash' ? { ...payload, paymentMethod, paidAmount: 50000 } : { ...payload, paymentMethod };
  }

  async function readStock(id: string) {
    const [product] = await withTransactionDatabase((database) =>
      database.select({ stock: products.stock }).from(products).where(eq(products.id, id)),
    );
    return product.stock;
  }

  function findReceipts(key?: string) {
    return withTransactionDatabase((database) =>
      database
        .select()
        .from(transactions)
        .where(and(eq(transactions.userId, cashier.id), key ? eq(transactions.idempotencyKey, key) : undefined)),
    );
  }

  test.each(['cash', 'qris'] as const)(
    'persists %s and replays concurrent or late duplicate submissions',
    async (paymentMethod) => {
      const productId = await createProduct(2);
      const payload = request(productId, 2, paymentMethod);
      const [first, duplicate] = await Promise.all([
        createTransaction(payload, cashier),
        createTransaction(payload, cashier),
      ]);
      expect(first).toEqual(duplicate);
      expect(first.invoiceNumber).toMatch(/^INV-\d{8}-\d{6,}$/);
      const amounts = {
        paymentMethod,
        total: 24000,
        paidAmount: paymentMethod === 'cash' ? 50000 : 24000,
        changeAmount: paymentMethod === 'cash' ? 26000 : 0,
      };
      expect(first).toMatchObject({
        ...amounts,
        items: [{ productId, productName: 'Test coffee', quantity: 2, price: 12000, subtotal: 24000 }],
      });
      expect(await readStock(productId)).toBe(0);
      expect(await findReceipts()).toMatchObject([amounts]);

      await withTransactionDatabase((database) =>
        database
          .update(products)
          .set({ price: 15000, deletedAt: new Date().toISOString() })
          .where(eq(products.id, productId)),
      );
      await expect(createTransaction(payload, cashier)).resolves.toEqual(first);
      const differentMethod = paymentMethod === 'cash' ? 'qris' : 'cash';
      await expect(
        createTransaction(
          { ...request(productId, 2, differentMethod), idempotencyKey: payload.idempotencyKey },
          cashier,
        ),
      ).rejects.toMatchObject({
        status: 409,
        details: {
          code: 'IDEMPOTENCY_CONFLICT',
          transaction: {
            id: first.id,
            invoiceNumber: first.invoiceNumber,
            paymentMethod: first.paymentMethod,
            total: first.total,
            paidAmount: first.paidAmount,
            changeAmount: first.changeAmount,
          },
        },
      });
      expect(await readStock(productId)).toBe(0);
      expect(await findReceipts(payload.idempotencyKey)).toHaveLength(1);
    },
  );

  test('replays an invoice with a Phase 2 cash hash after the hash format changes', async () => {
    const productId = await createProduct(2);
    const payload = request(productId);
    const receipt = await createTransaction(payload, cashier);
    const phase2Hash = createHash('sha256')
      .update(JSON.stringify([payload.paidAmount, payload.items]))
      .digest('hex');
    await withTransactionDatabase((database) =>
      database.update(transactions).set({ requestHash: phase2Hash }).where(eq(transactions.id, receipt.id)),
    );
    await expect(createTransaction(payload, cashier)).resolves.toEqual(receipt);
    await expect(createTransaction({ ...payload, paidAmount: 60000 }, cashier)).rejects.toMatchObject({
      details: { code: 'IDEMPOTENCY_CONFLICT' },
    });
    expect(await readStock(productId)).toBe(0);
  });

  test('concurrent checkouts with distinct keys cannot oversell the last unit', async () => {
    const productId = await createProduct(1);
    const outcomes = await Promise.allSettled([
      createTransaction(request(productId, 1, 'qris'), cashier),
      createTransaction(request(productId, 1), cashier),
    ]);
    expect(outcomes.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.find(({ status }) => status === 'rejected')).toMatchObject({
      reason: { status: 409, details: { code: 'INSUFFICIENT_STOCK', products: [{ productId, availableStock: 0 }] } },
    });
    expect(await readStock(productId)).toBe(0);
    expect(await findReceipts()).toHaveLength(1);
  });

  test.each(['cash', 'qris'] as const)(
    'rejects %s price and stock conflicts without writing',
    async (paymentMethod) => {
      const productId = await createProduct(1, 15000);
      const payload = request(productId, 2, paymentMethod);
      await expect(createTransaction(payload, cashier)).rejects.toMatchObject({
        status: 409,
        details: { code: 'PRICE_CHANGED', products: [{ productId, price: 15000 }] },
      });
      await expect(
        createTransaction({ ...payload, items: [{ productId, quantity: 2, expectedPrice: 15000 }] }, cashier),
      ).rejects.toMatchObject({
        status: 409,
        details: { code: 'INSUFFICIENT_STOCK', products: [{ productId, availableStock: 1 }] },
      });
      expect(await readStock(productId)).toBe(1);
      expect(await findReceipts()).toHaveLength(0);
    },
  );

  test('rolls back all decrements and the receipt if insertion of a detail fails', async () => {
    const firstProduct = await createProduct(3);
    const secondProduct = await createProduct(3);
    const key = randomUUID();
    await expect(
      insertTransactionWithItems(
        [firstProduct, secondProduct],
        (locked) => ({
          transaction: {
            subtotal: 24000,
            total: 24000,
            paymentMethod: 'cash',
            paidAmount: 24000,
            changeAmount: 0,
            userId: cashier.id,
            userName: cashier.name,
          },
          items: locked.map(({ id, name, price }, position) => ({
            productId: id,
            productName: name,
            price,
            quantity: 1,
            subtotal: position === 0 ? price : -1,
          })),
        }),
        { key, userId: cashier.id, requestHash: 'a'.repeat(64) },
      ),
    ).rejects.toMatchObject({ cause: { code: '23514', constraint: 'transaction_items_amounts_check' } });
    expect(await Promise.all([readStock(firstProduct), readStock(secondProduct)])).toEqual([3, 3]);
    expect(await findReceipts(key)).toHaveLength(0);
    await expect(createTransaction({ ...request(firstProduct), idempotencyKey: key }, cashier)).resolves.toMatchObject({
      total: 24000,
    });
  });
});
