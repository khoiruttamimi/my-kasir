import { expect, test } from '@jest/globals';
import { getMenus } from './util';

test.each(['admin', 'cashier', 'guest'] as const)('shows the nested Kasir menu for %s', (role) => {
  const menu = getMenus((candidate) => candidate === role);
  expect(menu[0]).toMatchObject({ key: '/dashboard/cashier', label: 'Kasir' });
});

test('guests see the same menus as admins and cashiers cannot see Users', () => {
  expect(getMenus((role) => role === 'guest')).toEqual(getMenus((role) => role === 'admin'));
  expect(getMenus((role) => role === 'cashier').map(({ label }) => label)).not.toContain('Users');
});
