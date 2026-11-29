/** @jest-environment jsdom */
import '@testing-library/jest-dom/jest-globals';
import { afterAll, afterEach, beforeAll, expect, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Transaction } from '@/models/transaction';
import TransactionsContainer from '../container';

// Rendering the full transaction history and Ant Design detail can exceed Jest's default jsdom timeout.
jest.setTimeout(20_000);

jest.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/transactions',
  useRouter: () => ({ push: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const originalFetch = globalThis.fetch;
const savedTransaction: Transaction = {
  id: 'historical-transaction',
  invoiceNumber: 'INV-20241002-000001',
  createdAt: '2024-10-02T05:00:00.000Z',
  userId: 'legacy-cashier',
  userName: 'Kasir Lama',
  paymentMethod: 'qris',
  subtotal: 24000,
  total: 24000,
  paidAmount: 24000,
  changeAmount: 0,
  items: [{ productId: 'deleted-product', productName: 'Kopi Klasik', price: 8000, quantity: 3, subtotal: 24000 }],
};

function response(data: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => data };
}

beforeAll(() => {
  const getComputedStyle = window.getComputedStyle.bind(window);
  // jsdom cannot measure the pseudo-element Ant Design uses for modal scrollbar sizing.
  jest.spyOn(window, 'getComputedStyle').mockImplementation((element) => getComputedStyle(element));
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: jest.fn((query: string) => ({
      matches: false,
      media: query,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    })),
  });
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

afterAll(() => {
  jest.restoreAllMocks();
});

test('loads the protected detail, recovers from an error, and prints the historical snapshots directly', async () => {
  let finishDetail!: (result: ReturnType<typeof response>) => void;
  const requestDetail = jest
    .fn<Promise<ReturnType<typeof response>>, []>()
    .mockImplementationOnce(() => new Promise((resolve) => (finishDetail = resolve)))
    .mockResolvedValueOnce(response(savedTransaction));
  const listPath = '/api/transactions?page=1&limit=10';
  const detailPath = `/api/transactions/${savedTransaction.id}`;
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    expect(init?.method ?? 'GET').toBe('GET');
    if (path === listPath) {
      return response({
        data: [{ ...savedTransaction, items: [] }],
        pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
      });
    }
    if (path === detailPath) return requestDetail();
    throw new Error(`Unexpected request: ${path}`);
  });
  globalThis.fetch = async (input, init) => (await request(String(input), init)) as Response;
  const print = jest.spyOn(window, 'print').mockImplementation(() => {
    const receipt = screen.getByRole('article', { name: 'Struk transaksi' });
    expect(receipt.parentElement).toHaveClass('printRoot');
    const item = within(within(receipt).getByRole('listitem'));
    expect(item.getByText('Kopi Klasik')).toBeInTheDocument();
    expect(item.getByText(/^3 × Rp\s*8\.000$/)).toBeInTheDocument();
    expect(item.getByText(/^Rp\s*24\.000$/)).toBeInTheDocument();
    expect(within(receipt).getByText('Kasir: Kasir Lama')).toBeInTheDocument();
    expect(within(receipt).getByText('Total dibayar')).toBeInTheDocument();
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <TransactionsContainer />
    </QueryClientProvider>,
  );

  fireEvent.click(await screen.findByRole('button', { name: `View ${savedTransaction.invoiceNumber}` }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Transaction Detail' }));
  expect(dialog.queryByRole('button', { name: 'Cetak Struk' })).not.toBeInTheDocument();
  await waitFor(() => expect(requestDetail).toHaveBeenCalledTimes(1));

  await act(async () => finishDetail(response({ message: 'Forbidden' }, 403)));
  expect(await dialog.findByText('Forbidden')).toBeInTheDocument();
  expect(dialog.queryByRole('button', { name: 'Cetak Struk' })).not.toBeInTheDocument();
  fireEvent.click(dialog.getByRole('button', { name: 'Retry' }));

  const printButton = await dialog.findByRole('button', { name: 'Cetak Struk' });
  expect(dialog.queryByRole('radio')).not.toBeInTheDocument();
  expect(print).not.toHaveBeenCalled();
  fireEvent.click(printButton);
  expect(print).toHaveBeenCalledTimes(1);
  fireEvent(window, new Event('afterprint'));
  expect(screen.queryByRole('article', { name: 'Struk transaksi' })).not.toBeInTheDocument();
  expect(dialog.getByText('Kopi Klasik')).toBeInTheDocument();
  expect(request.mock.calls.map(([path]) => path)).toEqual([listPath, detailPath, detailPath]);
});
