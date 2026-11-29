import { expect, test } from '@jest/globals';
import { loadSource } from '../../../../../tests/helpers/load-source';

test('list requests encode cashier search mode only when the caller opts in', async () => {
  const urls: string[] = [];
  const api = loadSource<typeof import('@/features/dashboard/products/api/product.api')>(
    'src/features/dashboard/products/api/product.api.ts',
    {
      '@/utils/api': {
        fetcher: async (url: string) => {
          urls.push(url);
          return { data: [] };
        },
      },
    },
  );
  const params = { page: 2, limit: 24, search: '001%_' };
  await api.getProducts(params);
  await api.getProducts({ ...params, searchMode: 'name-or-code' });
  await api.getProducts({ ...params, category: 'Bumbu & Saus %_', searchMode: 'name-or-code' });
  await api.getProductCategories();
  const legacy = new URL(urls[0], 'https://example.test');
  const cashier = new URL(urls[1], 'https://example.test');
  expect(legacy.pathname).toBe('/api/products');
  expect(cashier.pathname).toBe(legacy.pathname);
  expect(Object.fromEntries(legacy.searchParams)).toEqual({ page: '2', limit: '24', search: '001%_' });
  expect(Object.fromEntries(cashier.searchParams)).toEqual({
    page: '2',
    limit: '24',
    search: '001%_',
    searchMode: 'name-or-code',
  });
  expect(Object.fromEntries(new URL(urls[2], 'https://example.test').searchParams)).toEqual({
    ...Object.fromEntries(cashier.searchParams),
    category: 'Bumbu & Saus %_',
  });
  expect(urls[3]).toBe('/api/products/categories');
});
