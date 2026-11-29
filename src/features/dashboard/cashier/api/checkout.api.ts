import type { CheckoutConflict, CheckoutReceipt, CheckoutRequest } from '@/models/transaction';
import { ApiError, fetcher } from '@/utils/api';
import { isCashAmount } from '../utils/cash-payment';

const CHECKOUT_TIMEOUT_MS = 15_000;

export class CheckoutTimeout extends Error {}

export type CheckoutResult = { transaction: CheckoutReceipt; recovered: boolean };

export async function createCheckout(payload: CheckoutRequest): Promise<CheckoutResult> {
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
      fetcher<unknown>('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      }),
      timeout,
    ]);
    if (
      !isCheckoutReceipt(transaction) ||
      transaction.paymentMethod !== payload.paymentMethod ||
      (payload.paymentMethod === 'cash' && transaction.paidAmount !== payload.paidAmount)
    ) {
      throw new Error('Invalid checkout response');
    }
    return { transaction, recovered: false };
  } catch (error) {
    const conflict = getCheckoutConflict(error);
    if (conflict?.code !== 'IDEMPOTENCY_CONFLICT') throw error;
    return { transaction: conflict.transaction, recovered: true };
  } finally {
    clearTimeout(timer);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isCheckoutReceipt(value: unknown): value is CheckoutReceipt {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.invoiceNumber === 'string' &&
    Boolean(value.invoiceNumber.trim()) &&
    (value.paymentMethod === 'cash' || value.paymentMethod === 'qris') &&
    isCashAmount(value.total) &&
    isCashAmount(value.paidAmount) &&
    isCashAmount(value.changeAmount) &&
    value.changeAmount === value.paidAmount - value.total &&
    (value.paymentMethod === 'cash' || value.changeAmount === 0)
  );
}

export function getCheckoutConflict(error: unknown): CheckoutConflict | null {
  if (!(error instanceof ApiError) || error.status !== 409 || !isRecord(error.details)) return null;
  const { code, products, productIds, transaction } = error.details;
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
  return code === 'IDEMPOTENCY_CONFLICT' && isCheckoutReceipt(transaction) ? { code, transaction } : null;
}
