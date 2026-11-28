import type { CashCheckoutRequest, CheckoutConflict, Transaction } from '@/models/transaction';
import { ApiError, fetcher } from '@/utils/api';
import { isCashAmount } from '../cash-payment';

const CHECKOUT_TIMEOUT_MS = 15_000;

export class CheckoutTimeout extends Error {}

export async function createCashCheckout(payload: CashCheckoutRequest): Promise<Transaction> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new CheckoutTimeout();
      reject(error);
      controller.abort(error);
    }, CHECKOUT_TIMEOUT_MS);
  });

  try {
    const transaction = await Promise.race([
      fetcher<Transaction>('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      }),
      timeout,
    ]);
    if (
      !transaction ||
      typeof transaction.id !== 'string' ||
      typeof transaction.invoiceNumber !== 'string' ||
      !transaction.invoiceNumber.trim() ||
      transaction.paymentMethod !== 'cash' ||
      !isCashAmount(transaction.total) ||
      transaction.paidAmount !== payload.paidAmount ||
      !isCashAmount(transaction.changeAmount) ||
      transaction.changeAmount !== transaction.paidAmount - transaction.total
    ) {
      throw new Error('Invalid checkout response');
    }
    return transaction;
  } finally {
    clearTimeout(timer);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function getCheckoutConflict(error: unknown): CheckoutConflict | null {
  if (!(error instanceof ApiError) || error.status !== 409 || !isRecord(error.details)) return null;
  const { code, products, productIds } = error.details;
  if (
    code === 'PRICE_CHANGED' &&
    Array.isArray(products) &&
    products.every(
      (item): item is { productId: string; price: number } =>
        isRecord(item) && typeof item.productId === 'string' && isCashAmount(item.price),
    )
  ) {
    return { code, products };
  }
  if (
    code === 'INSUFFICIENT_STOCK' &&
    Array.isArray(products) &&
    products.every(
      (item): item is { productId: string; availableStock: number } =>
        isRecord(item) && typeof item.productId === 'string' && isCashAmount(item.availableStock),
    )
  ) {
    return { code, products };
  }
  if (
    code === 'PRODUCT_UNAVAILABLE' &&
    Array.isArray(productIds) &&
    productIds.every((id): id is string => typeof id === 'string')
  ) {
    return { code, productIds };
  }
  return code === 'IDEMPOTENCY_CONFLICT' ? { code } : null;
}
