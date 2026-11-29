/** @jest-environment jsdom */
import '@testing-library/jest-dom/jest-globals';
import { afterAll, afterEach, beforeAll, expect, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from 'antd';
import type { CashCheckoutRequest } from '@/models/transaction';
import CashierContainer from './container';

jest.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/cashier',
  useRouter: () => ({ push: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const product = { id: '11111111-1111-4111-8111-111111111111', name: 'Kopi', price: 12000, code: '00123', stock: 10 };
const originalFetch = globalThis.fetch;
const response = (data: unknown, status = 200) => ({ ok: status < 400, status, json: async () => data });
const transaction = {
  id: 'db-transaction',
  invoiceNumber: 'INV-20261128-000009',
  paymentMethod: 'cash',
  total: 12000,
  paidAmount: 20000,
  changeAmount: 8000,
};
const success = response(transaction);

beforeAll(() => {
  const getComputedStyle = window.getComputedStyle.bind(window);
  // jsdom cannot measure the pseudo-element Ant Design uses for modal scrollbar sizing.
  jest.spyOn(window, 'getComputedStyle').mockImplementation((element) => getComputedStyle(element));
});

afterAll(() => {
  jest.restoreAllMocks();
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  jest.useRealTimers();
});

function setup() {
  const checkout = jest.fn<
    Promise<ReturnType<typeof response>>,
    [CashCheckoutRequest, AbortSignal | null | undefined]
  >();
  const request = async (input: string, init?: RequestInit) => {
    if (input === '/api/transactions') return checkout(JSON.parse(String(init?.body)), init?.signal);
    return response({ data: [product], pagination: { page: 1, limit: 10, total: 1, totalPages: 1 } });
  };
  globalThis.fetch = request as typeof fetch;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: 0 } } });
  const invalidate = jest.spyOn(client, 'invalidateQueries');
  render(
    <App>
      <QueryClientProvider client={client}>
        <CashierContainer />
      </QueryClientProvider>
    </App>,
  );
  return { checkout, invalidate };
}

const catalogProduct = () => screen.findByRole('button', { name: /^Kopi.*00123/ });
const cartPay = () => screen.getByRole('button', { name: 'Bayar' });
const pay = () => screen.getByRole('button', { name: 'Konfirmasi pembayaran' });
const tender = () => screen.getByRole('textbox', { name: 'Uang diterima' });
const fillTender = (value: string) => fireEvent.change(tender(), { target: { value } });
const increase = () => screen.getByRole('button', { name: 'Tambah jumlah Kopi' });

async function openPayment(launcher = cartPay()) {
  fireEvent.click(launcher);
  return within(await screen.findByRole('dialog', { name: 'Pembayaran Tunai' }));
}

test('Bayar opens a dialog with the total and preserves tender when returning to the cart', async () => {
  const { checkout } = setup();
  expect(cartPay()).toBeDisabled();
  fireEvent.click(await catalogProduct());
  expect(cartPay()).toBeEnabled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Uang diterima' })).not.toBeInTheDocument();

  const payment = await openPayment();
  expect(payment.getByText('Total pembayaran')).toBeInTheDocument();
  expect(payment.getByText(/^Rp\s*12\.000$/)).toBeInTheDocument();
  expect(tender()).toHaveValue('15.000');
  expect(payment.getByRole('button', { name: /^Rp\s*15\.000$/ })).toHaveAttribute('aria-pressed', 'true');
  expect(payment.getByRole('status')).toHaveTextContent(/Kembalian\s*Rp\s*3\.000/);
  fillTender('1,25');
  expect(tender()).toHaveAttribute('aria-invalid', 'true');
  expect(pay()).toBeDisabled();
  fillTender('10000');
  fireEvent.blur(tender());
  expect(tender()).toHaveValue('10.000');
  expect(payment.getByRole('status')).toHaveTextContent(/Kekurangan\s*Rp\s*2\.000/);
  expect(pay()).toBeDisabled();

  const exactCash = payment.getByRole('button', { name: 'Uang Pas' });
  fireEvent.click(exactCash);
  expect(exactCash).toHaveAttribute('aria-pressed', 'true');
  expect(tender()).toHaveValue('12.000');
  expect(payment.getByRole('status')).toHaveTextContent(/Kembalian\s*Rp\s*0/);
  expect(pay()).toBeEnabled();
  expect(payment.getAllByRole('button', { name: /^Rp\s*[\d.]+$/ })).toHaveLength(4);
  const quickCash = payment.getByRole('button', { name: /^Rp\s*100\.000$/ });
  fireEvent.click(quickCash);
  expect(quickCash).toHaveAttribute('aria-pressed', 'true');
  expect(exactCash).toHaveAttribute('aria-pressed', 'false');
  expect(tender()).toHaveValue('100.000');
  expect(payment.getByRole('status')).toHaveTextContent(/Kembalian\s*Rp\s*88\.000/);

  fireEvent.click(payment.getByRole('button', { name: 'Kembali ke keranjang' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.getByText('1 item')).toBeInTheDocument();
  await openPayment();
  expect(tender()).toHaveValue('100.000');
  expect(checkout).not.toHaveBeenCalled();
});

test('blocks repeat submission and cart changes while pending, then clears only after the backend receipt', async () => {
  const { checkout, invalidate } = setup();
  let finish!: (result: typeof success) => void;
  checkout.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const productButton = await catalogProduct();
  fireEvent.click(productButton);
  const payment = await openPayment();
  fillTender('20000');
  const payButton = pay();
  fireEvent.click(payButton);
  fireEvent.click(payButton);
  await waitFor(() => expect(checkout).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByRole('button', { name: /Memproses pembayaran/ })).toBeDisabled());
  expect(productButton).toBeDisabled();
  expect(increase()).toBeDisabled();
  expect(screen.getByRole('textbox', { name: 'Jumlah Kopi' })).toBeDisabled();
  expect(tender()).toBeDisabled();
  expect(payment.getByRole('button', { name: 'Kembali ke keranjang' })).toBeDisabled();
  expect(screen.getByRole('textbox', { name: 'Cari nama atau kode produk' })).toHaveAttribute('readonly');
  expect(screen.getByText('1 item')).toBeInTheDocument();
  expect(checkout.mock.calls[0][0]).toEqual({
    idempotencyKey: expect.stringMatching(/^[a-f0-9-]{36}$/),
    items: [{ productId: product.id, quantity: 1, expectedPrice: 12000 }],
    paymentMethod: 'cash',
    paidAmount: 20000,
  });

  await act(async () => finish(success));
  const dialog = within(await screen.findByRole('dialog', { name: 'Pembayaran berhasil' }));
  expect(dialog.getByText('INV-20261128-000009')).toBeInTheDocument();
  expect(dialog.getByText(/Rp\s*12\.000/)).toBeInTheDocument();
  expect(dialog.getByText(/Rp\s*20\.000/)).toBeInTheDocument();
  expect(dialog.getByRole('heading', { name: /Rp\s*8\.000/ })).toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: 'Pembayaran Tunai' })).not.toBeInTheDocument();
  expect(screen.getByText('Keranjang masih kosong.')).toBeInTheDocument();
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['products'] });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['transactions'] });
  fireEvent.click(dialog.getByRole('button', { name: 'Transaksi Baru' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Cari nama atau kode produk' })).toHaveFocus());
  expect(cartPay()).toBeDisabled();
  fireEvent.click(await catalogProduct());
  await openPayment();
  expect(tender()).toHaveValue('15.000');
});

test('uses corrected prices without paying automatically and preserves quantity on a stock conflict', async () => {
  const { checkout } = setup();
  checkout.mockResolvedValueOnce(
    response({ details: { code: 'PRICE_CHANGED', products: [{ productId: product.id, price: 18000 }] } }, 409),
  );
  checkout.mockResolvedValueOnce(
    response(
      { details: { code: 'INSUFFICIENT_STOCK', products: [{ productId: product.id, availableStock: 1 }] } },
      409,
    ),
  );
  fireEvent.click(await catalogProduct());
  const quantity = screen.getByRole('textbox', { name: 'Jumlah Kopi' });
  fireEvent.change(quantity, { target: { value: '2' } });
  fireEvent.blur(quantity);
  const payment = await openPayment();
  expect(tender()).toHaveValue('25.000');
  fireEvent.click(pay());

  expect(await screen.findByText(/Harga berubah untuk Kopi/)).toBeInTheDocument();
  const cartLine = within(screen.getByRole('region', { name: 'Keranjang' })).getByRole('listitem');
  expect(within(cartLine).getByText(/^Rp\s*36\.000$/, { selector: 'strong' })).toBeInTheDocument();
  expect(payment.getByText(/^Rp\s*36\.000$/)).toBeInTheDocument();
  expect(tender()).toHaveValue('25.000');
  expect(pay()).toBeDisabled();
  expect(checkout).toHaveBeenCalledTimes(1);

  fillTender('50000');
  fireEvent.click(pay());
  expect(await screen.findByText(/Stok tidak mencukupi untuk Kopi \(1 tersedia\)/)).toBeInTheDocument();
  expect(screen.getByText('2 item')).toBeInTheDocument();
  expect(increase()).toBeDisabled();
  expect(screen.getByText('Stok tersedia 1. Kurangi jumlah atau hapus produk.')).toBeInTheDocument();
  expect(tender()).toHaveValue('50000');
  const [initial, corrected] = checkout.mock.calls.map(([request]) => request);
  expect(initial.paidAmount).toBe(25000);
  expect(corrected.items).toEqual([{ productId: product.id, quantity: 2, expectedPrice: 18000 }]);
  expect(corrected.idempotencyKey).not.toBe(initial.idempotencyKey);
});

test.each(['network error', 'server error', 'timeout'])(
  'preserves the request after a %s and retries with the same key',
  async (kind) => {
    const { checkout } = setup();
    if (kind === 'network error') checkout.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    else if (kind === 'server error') checkout.mockResolvedValueOnce(response({ message: 'Unavailable' }, 500));
    else checkout.mockImplementationOnce(() => new Promise(() => {}));
    checkout.mockResolvedValueOnce(success);
    fireEvent.click(await catalogProduct());
    const payment = await openPayment();
    fillTender('20000');

    if (kind === 'timeout') jest.useFakeTimers();
    fireEvent.click(pay());
    if (kind === 'timeout') {
      await act(async () => {
        await jest.advanceTimersByTimeAsync(15_001);
      });
      expect(checkout.mock.calls[0][1]?.aborted).toBe(true);
    }
    expect(await screen.findByRole('button', { name: 'Coba lagi pembayaran' })).toBeEnabled();
    expect(tender()).toHaveValue('20000');
    expect(tender()).toBeEnabled();
    expect(payment.getByRole('button', { name: 'Uang Pas' })).toBeEnabled();
    expect(increase()).toBeEnabled();
    expect(screen.getByText('1 item')).toBeInTheDocument();
    if (kind === 'network error') {
      fireEvent.click(payment.getByRole('button', { name: 'Kembali ke keranjang' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(increase()).toBeEnabled();
      expect(screen.getByText(/Status pembayaran sebelumnya akan diperiksa/)).toBeInTheDocument();
      await openPayment(screen.getByRole('button', { name: 'Lanjutkan pembayaran' }));
      expect(tender()).toHaveValue('20000');
    }
    fireEvent.click(screen.getByRole('button', { name: 'Coba lagi pembayaran' }));

    expect(await screen.findByRole('dialog', { name: 'Pembayaran berhasil' })).toBeInTheDocument();
    expect(checkout).toHaveBeenCalledTimes(2);
    expect(checkout.mock.calls[1][0]).toEqual(checkout.mock.calls[0][0]);
  },
);

test.each([false, true])(
  'can revise a checkout after a server error (previous receipt exists: %s)',
  async (recorded) => {
    const { checkout } = setup();
    checkout.mockResolvedValueOnce(response({ message: 'Unavailable' }, 500));
    checkout.mockResolvedValueOnce(
      recorded
        ? response({ details: { code: 'IDEMPOTENCY_CONFLICT', transaction } }, 409)
        : response({ ...transaction, total: 24000, paidAmount: 30000, changeAmount: 6000 }),
    );
    fireEvent.click(await catalogProduct());
    const payment = await openPayment();
    fillTender('20000');
    fireEvent.click(pay());

    await screen.findByRole('button', { name: 'Coba lagi pembayaran' });
    fireEvent.click(payment.getByRole('button', { name: 'Kembali ke keranjang' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(increase());
    await openPayment(screen.getByRole('button', { name: 'Lanjutkan pembayaran' }));
    const retry = screen.getByRole('button', { name: 'Coba lagi pembayaran' });
    expect(retry).toBeDisabled();
    fillTender('30000');
    expect(retry).toBeEnabled();
    fireEvent.click(retry);

    const receipt = within(await screen.findByRole('dialog', { name: 'Pembayaran berhasil' }));
    expect(checkout).toHaveBeenCalledTimes(2);
    const [first, second] = checkout.mock.calls.map(([request]) => request);
    expect(second).toEqual({
      ...first,
      paidAmount: 30000,
      items: [{ productId: product.id, quantity: 2, expectedPrice: 12000 }],
    });
    expect(receipt.getByText(transaction.invoiceNumber)).toBeInTheDocument();
    if (recorded) {
      expect(receipt.getByText(/Pembayaran sebelumnya sudah tercatat/)).toBeInTheDocument();
      expect(receipt.getByText(/Rp\s*20\.000/)).toBeInTheDocument();
    } else {
      expect(receipt.getByText(/Rp\s*30\.000/)).toBeInTheDocument();
    }
    expect(screen.getByText('Keranjang masih kosong.')).toBeInTheDocument();
  },
);
