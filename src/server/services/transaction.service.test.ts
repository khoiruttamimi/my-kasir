import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { expect, test } from '@jest/globals';
import { loadSource } from '../../../tests/helpers/load-source';
import type { PreparedTransaction } from '@/server/repositories/transaction.repository';
import { MAX_TRANSACTION_AMOUNT } from '@/models/transaction';
const productId = '11111111-1111-4111-8111-111111111111';
let products = [{ id: productId, name: 'Historical name', price: 10000, stock: 2 }];
let checkoutIdentity: { requestHash: string; legacyCashHash?: string } | undefined;
let query: unknown;
const repository = {
  findTransactions: async (params: { page: number; limit: number; search: string }) => {
    query = params;
    return { data: [], pagination: params };
  },
  findTransactionById: async () => null,
  insertTransactionWithItems: async (
    _ids: string[],
    prepare: (currentProducts: { id: string; name: string; price: number }[]) => PreparedTransaction,
    identity?: typeof checkoutIdentity,
  ) => {
    const prepared = prepare(products);
    checkoutIdentity = identity;
    return { ...prepared.transaction, items: prepared.items };
  },
};
const service = loadSource<typeof import('@/server/services/transaction.service')>(
  'src/server/services/transaction.service.ts',
  {
    'server-only': {},
    '@/models/transaction': { MAX_TRANSACTION_AMOUNT },
    '@/utils/api': loadSource<typeof import('@/utils/api')>('src/utils/api.ts'),
    '@/server/repositories/transaction.repository': repository,
  },
);
const cashier = { id: '1', name: 'Cashier' };
const payload = () => ({
  items: [{ productId, quantity: 2, price: 1, productName: 'Forged', subtotal: 2 }],
  total: 2,
  paymentMethod: 'cash',
  paidAmount: 25000,
  userId: 'forged',
});
const checkout = () => ({
  ...payload(),
  idempotencyKey: '22222222-2222-4222-8222-222222222222',
  items: [{ productId, quantity: 2, expectedPrice: 10000 }],
});

test('uses database snapshots and server totals, with authenticated cashier identity', async () => {
  const result = await service.createTransaction(payload(), cashier);
  expect(result.items).toStrictEqual([
    { productId, productName: 'Historical name', price: 10000, quantity: 2, subtotal: 20000 },
  ]);
  expect(result.total).toBe(20000);
  expect(result.subtotal).toBe(20000);
  expect(result.changeAmount).toBe(5000);
  expect(result.userId).toBe('1');
  products[0].price = 12000;
  expect(result.items[0].price).toBe(10000);
  products[0].price = 10000;
});

test('rejects missing or soft-deleted products before preparing an insert', async () => {
  const saved = products;
  products = [];
  try {
    await assert.rejects(service.createTransaction(payload(), cashier), /inactive/);
  } finally {
    products = saved;
  }
});

test('rejects invalid quantities, duplicates, underpayment, and overflow', async () => {
  for (const quantity of [0, -1, 1.5, '2', Infinity, 2147483647]) {
    await assert.rejects(service.createTransaction({ ...payload(), items: [{ productId, quantity }] }, cashier));
  }
  await assert.rejects(
    service.createTransaction(
      {
        ...payload(),
        items: [
          { productId, quantity: 1 },
          { productId, quantity: 1 },
        ],
      },
      cashier,
    ),
    /only once/,
  );
  await assert.rejects(service.createTransaction({ ...payload(), paidAmount: 1 }, cashier), /cover/);
});

test('QRIS requires exact payment and returns zero change', async () => {
  await assert.rejects(service.createTransaction({ ...payload(), paymentMethod: 'qris' }, cashier), /equal/);
  const result = await service.createTransaction({ ...payload(), paymentMethod: 'qris', paidAmount: 20000 }, cashier);
  expect(result.changeAmount).toBe(0);
});

test('cash checkout validates the key, integer tender, and per-item expected price', async () => {
  for (const paidAmount of [-1, 10.25, '25000', MAX_TRANSACTION_AMOUNT + 1]) {
    await assert.rejects(service.createTransaction({ ...checkout(), paidAmount }, cashier), /paidAmount/);
  }
  await assert.rejects(service.createTransaction({ ...checkout(), idempotencyKey: 'invalid' }, cashier), /UUID/);
  await assert.rejects(service.createTransaction({ ...checkout(), idempotencyKey: undefined }, cashier), /required/);
  await assert.rejects(service.createTransaction({ ...checkout(), paymentMethod: 'card' }, cashier), /cash or qris/);
  await assert.rejects(
    service.createTransaction({ ...checkout(), items: [{ productId, quantity: 2 }] }, cashier),
    /expectedPrice/,
  );
  expect(await service.createTransaction(checkout(), cashier)).toMatchObject({ total: 20000, changeAmount: 5000 });
});

test('QRIS checkout uses the locked total and includes the payment method in the request hash', async () => {
  const cash = { ...checkout(), paidAmount: 20000 };
  await service.createTransaction(cash, cashier);
  const cashIdentity = checkoutIdentity;
  const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  expect(cashIdentity).toMatchObject({
    requestHash: hash(['cash', cash.paidAmount, cash.items]),
    legacyCashHash: hash([cash.paidAmount, cash.items]),
  });

  const qris = { ...cash, paymentMethod: 'qris', paidAmount: undefined };
  const result = await service.createTransaction(qris, cashier);
  expect(result).toMatchObject({ paymentMethod: 'qris', total: 20000, paidAmount: 20000, changeAmount: 0 });
  expect(checkoutIdentity?.requestHash).toBe(hash(['qris', null, cash.items]));
  expect(checkoutIdentity?.legacyCashHash).toBeUndefined();
  expect(await service.createTransaction({ ...qris, paidAmount: 1 }, cashier)).toEqual(result);
  expect(checkoutIdentity?.requestHash).toBe(hash(['qris', null, cash.items]));
});

test('validates pagination and forwards existing search parameters', async () => {
  for (const params of [{ page: 0 }, { limit: -1 }, { page: 1.5 }, { page: Number.MAX_SAFE_INTEGER, limit: 10 }]) {
    await assert.rejects(service.getTransactions(params), /positive integers/);
  }
  await service.getTransactions({ page: 2, limit: 5, search: ' Invoice_% ' });
  expect(query).toStrictEqual({ page: 2, limit: 5, search: ' Invoice_% ' });
  expect(await service.getTransactionById('legacy-invalid-id')).toBe(null);
});
