import { expect, test } from '@jest/globals';
import { MAX_TRANSACTION_AMOUNT } from '@/models/transaction';
import { getCashBalance, getQuickCashOptions, parseCashAmount } from './cash-payment';

test.each([
  ['0', 0],
  ['12500', 12500],
  [' 1.250.000 ', 1250000],
  ['2.147.483.647', MAX_TRANSACTION_AMOUNT],
  ['', null],
  ['-500', null],
  ['1,5', null],
  ['1.50', null],
  ['1e5', null],
  ['2147483648', null],
])('parses Rupiah input %j as %s', (input, expected) => {
  expect(parseCashAmount(input)).toBe(expected);
});

test('offers up to four cash options and excludes duplicates, exact cash, and overflow', () => {
  expect(getQuickCashOptions(12000)).toEqual([15000, 20000, 50000, 100000]);
  expect(getQuickCashOptions(17000)).toEqual([20000, 25000, 50000, 100000]);
  expect(getQuickCashOptions(20000)).toEqual([25000, 30000, 40000, 50000]);
  expect(getQuickCashOptions(151000)).toEqual([155000, 160000, 165000, 200000]);
  expect(getQuickCashOptions(MAX_TRANSACTION_AMOUNT - 5000)).toEqual([2147480000]);
  expect(getQuickCashOptions(MAX_TRANSACTION_AMOUNT)).toEqual([]);
  expect(getQuickCashOptions(0)).toEqual([]);
});

test('calculates exact payment, change, and shortage only for valid inputs', () => {
  expect(getCashBalance(12000, 12000)).toBe(0);
  expect(getCashBalance(12000, 15000)).toBe(3000);
  expect(getCashBalance(12000, 10000)).toBe(-2000);
  expect(getCashBalance(12000, null)).toBeNull();
  expect(getCashBalance(12000, -1)).toBeNull();
  expect(getCashBalance(MAX_TRANSACTION_AMOUNT + 1, 12000)).toBeNull();
});
