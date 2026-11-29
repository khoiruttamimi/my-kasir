import 'server-only';

import { createHash } from 'node:crypto';
import { MAX_TRANSACTION_AMOUNT, type CheckoutConflict } from '@/models/transaction';
import { ApiError } from '@/utils/api';
import {
  findTransactionById,
  findTransactions,
  insertTransactionWithItems,
  type CheckoutIdentity,
} from '@/server/repositories/transaction.repository';

export interface GetTransactionsParams {
  page?: number;
  limit?: number;
  search?: string;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function integer(value: unknown, field: string, minimum = 0): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum || value > MAX_TRANSACTION_AMOUNT) {
    throw new ApiError(`${field} must be an integer between ${minimum} and ${MAX_TRANSACTION_AMOUNT}`, 400);
  }
  return value;
}

export async function getTransactions({ page = 1, limit = 10, search = '' }: GetTransactionsParams = {}) {
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    !Number.isSafeInteger((page - 1) * limit)
  ) {
    throw new ApiError('Page and limit must be positive integers', 400);
  }
  return findTransactions({ page, limit, search });
}

export async function getTransactionById(id: string) {
  if (!UUID_PATTERN.test(id)) return null;
  return findTransactionById(id);
}

export async function createTransaction(body: unknown, cashier: { id: string; name?: string | null }) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError('Request body must be an object', 400);
  }
  const payload = body as Record<string, unknown>;
  const idempotencyKey = payload.idempotencyKey;
  if (idempotencyKey !== undefined && (typeof idempotencyKey !== 'string' || !UUID_PATTERN.test(idempotencyKey))) {
    throw new ApiError('idempotencyKey must be a UUID', 400);
  }
  if (!Array.isArray(payload.items) || !payload.items.length) {
    throw new ApiError('items must be a non-empty array', 400);
  }
  const seen = new Set<string>();
  const requestedItems = payload.items.map((item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item))
      throw new ApiError('Each item must be an object', 400);
    const { productId, quantity, expectedPrice } = item as Record<string, unknown>;
    if (typeof productId !== 'string' || !UUID_PATTERN.test(productId))
      throw new ApiError('productId must be a UUID', 400);
    const id = productId.toLowerCase();
    if (seen.has(id)) throw new ApiError('Each product must appear only once', 400);
    seen.add(id);
    if (expectedPrice !== undefined && !idempotencyKey) throw new ApiError('idempotencyKey is required', 400);
    return {
      productId: id,
      quantity: integer(quantity, 'quantity', 1),
      expectedPrice: idempotencyKey ? integer(expectedPrice, 'expectedPrice') : undefined,
    };
  });
  const paymentMethod = payload.paymentMethod;
  if (paymentMethod !== 'cash' && paymentMethod !== 'qris')
    throw new ApiError('paymentMethod must be cash or qris', 400);
  const tender = idempotencyKey && paymentMethod === 'qris' ? null : integer(payload.paidAmount, 'paidAmount');
  if (!cashier.id || cashier.id.length > 255 || !cashier.name?.trim() || cashier.name.length > 255) {
    throw new ApiError('Authenticated cashier must have an ID and name', 400);
  }
  const userName = cashier.name;
  let checkout: CheckoutIdentity | undefined;
  if (idempotencyKey) {
    const canonicalItems = [...requestedItems].sort((a, b) => a.productId.localeCompare(b.productId));
    checkout = {
      key: idempotencyKey.toLowerCase(),
      userId: cashier.id,
      requestHash: createHash('sha256')
        .update(JSON.stringify([paymentMethod, tender, canonicalItems]))
        .digest('hex'),
      // Phase 2 persisted hashes before the method was included. Keep in-flight cash retries compatible.
      legacyCashHash:
        paymentMethod === 'cash'
          ? createHash('sha256')
              .update(JSON.stringify([tender, canonicalItems]))
              .digest('hex')
          : undefined,
    };
  }
  return insertTransactionWithItems(
    requestedItems.map((item) => item.productId),
    (currentProducts) => {
      const byId = new Map(currentProducts.map((product) => [product.id, product]));
      const lines = requestedItems.map(({ productId, quantity, expectedPrice }) => {
        const product = byId.get(productId);
        if (!product) {
          const message = `Product ${productId} does not exist or is inactive`;
          if (checkout) {
            throw new ApiError(message, 409, {
              code: 'PRODUCT_UNAVAILABLE',
              productIds: [productId],
            } satisfies CheckoutConflict);
          }
          throw new ApiError(message, 400);
        }
        return { product, quantity, expectedPrice, price: integer(product.price, 'Product price') };
      });
      if (checkout) {
        const changed = lines
          .filter(({ price, expectedPrice }) => price !== expectedPrice)
          .map(({ product, price }) => ({ productId: product.id, price }));
        if (changed.length) {
          throw new ApiError('Product prices changed', 409, {
            code: 'PRICE_CHANGED',
            products: changed,
          } satisfies CheckoutConflict);
        }
        const shortages = lines
          .filter(({ product, quantity }) => product.stock < quantity)
          .map(({ product }) => ({ productId: product.id, availableStock: product.stock }));
        if (shortages.length) {
          throw new ApiError('Insufficient product stock', 409, {
            code: 'INSUFFICIENT_STOCK',
            products: shortages,
          } satisfies CheckoutConflict);
        }
      }
      const items = lines.map(({ product, quantity, price }) => ({
        productId: product.id,
        productName: product.name,
        price,
        quantity,
        subtotal: integer(price * quantity, 'Item subtotal'),
      }));
      const total = integer(
        items.reduce((sum, item) => sum + item.subtotal, 0),
        'Transaction total',
      );
      const paidAmount = tender ?? total;
      if (paidAmount < total) throw new ApiError('paidAmount must cover the transaction total', 400);
      if (paymentMethod === 'qris' && paidAmount !== total)
        throw new ApiError('QRIS paidAmount must equal the transaction total', 400);
      return {
        transaction: {
          subtotal: total,
          total,
          paymentMethod,
          paidAmount,
          changeAmount: paidAmount - total,
          userId: cashier.id,
          userName,
        },
        items,
      };
    },
    checkout,
  );
}
