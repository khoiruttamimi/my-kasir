/** @jest-environment jsdom */
import '@testing-library/jest-dom/jest-globals';
import { afterAll, beforeAll, expect, test } from '@jest/globals';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from 'antd';
import ProductsContainer from '../container';

jest.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/products',
  useRouter: () => ({ push: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { role: 'cashier' } }, status: 'authenticated' }),
}));

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    value: () => ({ matches: false, addListener: jest.fn(), removeListener: jest.fn() }),
  });

  // jsdom cannot measure the scrollbar pseudo-element used by Ant Design's table.
  const getComputedStyle = window.getComputedStyle.bind(window);
  jest.spyOn(window, 'getComputedStyle').mockImplementation((element) => getComputedStyle(element));
});

afterAll(() => {
  jest.restoreAllMocks();
});

test('a cashier sees products and enabled add, edit, and delete controls', () => {
  const product = {
    id: 'coffee',
    code: '00123',
    name: 'Kopi',
    category: 'Minuman',
    price: 12000,
    stock: 10,
    createdAt: '',
    updatedAt: '',
  };
  const products = { data: [product], pagination: { page: 1, limit: 10, total: 1, totalPages: 1 } };
  const client = new QueryClient({
    defaultOptions: { queries: { initialData: products, staleTime: Infinity, gcTime: 0 } },
  });

  render(
    <QueryClientProvider client={client}>
      <App>
        <ProductsContainer />
      </App>
    </QueryClientProvider>,
  );

  const row = within(screen.getByRole('row', { name: /Kopi/ }));
  expect(screen.getByRole('button', { name: 'Add product' })).toBeEnabled();
  expect(row.getByRole('button', { name: 'edit' })).toBeEnabled();
  expect(row.getByRole('button', { name: 'delete' })).toBeEnabled();
});
