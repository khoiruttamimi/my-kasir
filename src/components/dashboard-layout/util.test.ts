import { expect, test } from '@jest/globals';
import { getMenus } from './util';

test.each(['admin', 'cashier'] as const)('shows the nested Kasir menu for %s', (role) => {
  const menu = getMenus((candidate) => candidate === role);
  expect(menu[0]).toMatchObject({ key: '/dashboard/cashier', label: 'Kasir' });
});
