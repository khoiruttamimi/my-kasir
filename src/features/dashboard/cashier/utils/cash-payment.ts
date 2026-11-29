import { MAX_TRANSACTION_AMOUNT } from '@/models/transaction';

export function isCashAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_TRANSACTION_AMOUNT;
}

export function parseCashAmount(input: string): number | null {
  const value = input.trim();
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(value)) return null;
  const amount = Number(value.replaceAll('.', ''));
  return isCashAmount(amount) ? amount : null;
}

export function getQuickCashOptions(total: number): number[] {
  if (!isCashAmount(total) || total === 0) return [];

  const maxOptions = 4;
  const smallestStep = 5_000;
  const rounded = [smallestStep, 10_000, 20_000, 50_000, 100_000].map((step) => (Math.floor(total / step) + 1) * step);
  const options = new Set(rounded.filter(isCashAmount));

  // Fill any slots lost to duplicate rounded amounts with the next Rp5,000 multiples.
  for (
    let amount = rounded[0] + smallestStep;
    options.size < maxOptions && isCashAmount(amount);
    amount += smallestStep
  ) {
    options.add(amount);
  }
  return [...options].sort((a, b) => a - b).slice(0, maxOptions);
}

export function getCashBalance(total: number, paidAmount: number | null): number | null {
  return isCashAmount(total) && isCashAmount(paidAmount) ? paidAmount - total : null;
}
