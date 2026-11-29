/** @jest-environment jsdom */
import '@testing-library/jest-dom/jest-globals';
import { afterAll, afterEach, beforeAll, expect, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from 'antd';
import type { CheckoutRequest, Transaction } from '@/models/transaction';
import CashierContainer from '../container';

// Rendering the full cashier with Ant Design can exceed Jest's default timeout in jsdom.
jest.setTimeout(20_000);

jest.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/cashier',
  useRouter: () => ({ push: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const product = { id: '11111111-1111-4111-8111-111111111111', name: 'Kopi', price: 12000, code: '00123', stock: 10 };
const originalFetch = globalThis.fetch;
const originalPrint = window.print;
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
const qrisSuccess = response({ ...transaction, paymentMethod: 'qris', paidAmount: 12000, changeAmount: 0 });
const savedDetail: Transaction = {
  ...transaction,
  paymentMethod: 'cash',
  subtotal: 12000,
  createdAt: '2026-11-28T08:00:00.000Z',
  userId: 'saved-cashier',
  userName: 'Kasir Tercatat',
  items: [{ productId: product.id, productName: 'Kopi Tercatat', quantity: 1, price: 12000, subtotal: 12000 }],
};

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
  window.print = originalPrint;
  jest.useRealTimers();
});

function setup() {
  const checkout = jest.fn<Promise<ReturnType<typeof response>>, [CheckoutRequest, AbortSignal | null | undefined]>();
  const detail = jest.fn(async () => response(savedDetail));
  const request = async (input: string, init?: RequestInit) => {
    if (input === '/api/transactions') return checkout(JSON.parse(String(init?.body)), init?.signal);
    if (input === `/api/transactions/${transaction.id}`) return detail();
    if (input === '/api/products/categories') return response({ data: ['Minuman'] });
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
  return { checkout, detail, invalidate };
}

const catalogProduct = () => screen.findByRole('button', { name: /^Kopi.*00123/ });
const cartPay = () => screen.getByRole('button', { name: 'Bayar' });
const pay = () => screen.getByRole('button', { name: 'Konfirmasi' });
const cashMethod = () => screen.getByRole('radio', { name: 'Tunai' });
const qrisMethod = () => screen.getByRole('radio', { name: 'QRIS' });
const tender = () => screen.getByRole('textbox', { name: 'Uang diterima' });
const fillTender = (value: string) => fireEvent.change(tender(), { target: { value } });
const increase = () => screen.getByRole('button', { name: 'Tambah jumlah Kopi' });

async function openPayment(launcher = cartPay(), method = 'Tunai') {
  fireEvent.click(launcher);
  return within(await screen.findByRole('dialog', { name: `Pembayaran ${method}` }));
}

async function retryPayment() {
  await screen.findByText(/Status transaksi belum diketahui/);
  return waitFor(() => {
    const button = pay();
    expect(button).toBeEnabled();
    return button;
  });
}

test('Bayar opens a dialog with the total and preserves tender when returning to the cart', async () => {
  const { checkout } = setup();
  expect(cartPay()).toBeDisabled();
  fireEvent.click(await catalogProduct());
  expect(cartPay()).toBeEnabled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Uang diterima' })).not.toBeInTheDocument();

  const payment = await openPayment();
  const exactCash = payment.getByRole('button', { name: 'Uang Pas' });
  expect(payment.getByText('Total pembayaran')).toBeInTheDocument();
  expect(payment.getByText(/^Rp\s*12\.000$/)).toBeInTheDocument();
  expect(tender()).toHaveValue('12.000');
  expect(exactCash).toHaveAttribute('aria-pressed', 'true');
  expect(payment.getByRole('status')).toHaveTextContent(/Kembalian\s*Rp\s*0/);
  expect(pay()).toBeEnabled();
  fillTender('1,25');
  expect(tender()).toHaveAttribute('aria-invalid', 'true');
  expect(pay()).toBeDisabled();
  fillTender('10000');
  fireEvent.blur(tender());
  expect(tender()).toHaveValue('10.000');
  expect(payment.getByRole('status')).toHaveTextContent(/Kekurangan\s*Rp\s*2\.000/);
  expect(pay()).toBeDisabled();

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

  fireEvent.click(payment.getByRole('button', { name: 'Kembali' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.getByText('1 item')).toBeInTheDocument();
  await openPayment();
  expect(tender()).toHaveValue('100.000');
  expect(checkout).not.toHaveBeenCalled();
});

test('switches payment methods in the same dialog and preserves entered cash', async () => {
  const { checkout } = setup();
  fireEvent.click(await catalogProduct());
  const payment = await openPayment();
  const dialog = screen.getByRole('dialog', { name: 'Pembayaran Tunai' });
  expect(cashMethod()).toBeChecked();
  fillTender('20000');
  fireEvent.click(qrisMethod());

  expect(screen.getByRole('dialog', { name: 'Pembayaran QRIS' })).toBe(dialog);
  expect(qrisMethod()).toBeChecked();
  expect(payment.getByText(/^Rp\s*12\.000$/)).toBeInTheDocument();
  expect(payment.getByRole('img', { name: /QRIS DEMO/ })).toHaveAttribute('src', '/images/qris.png');
  expect(payment.getByText(/Pastikan pembayaran sudah diterima dan nominalnya sesuai/)).toBeInTheDocument();
  expect(payment.queryByRole('textbox', { name: 'Uang diterima' })).not.toBeInTheDocument();
  expect(payment.queryByRole('button', { name: 'Uang Pas' })).not.toBeInTheDocument();
  expect(payment.queryByText('Kembalian')).not.toBeInTheDocument();
  expect(pay()).toBeEnabled();

  fireEvent.click(cashMethod());
  expect(tender()).toHaveValue('20000');
  expect(checkout).not.toHaveBeenCalled();
});

test('blocks repeat submission and cart changes while pending, then clears only after the backend receipt', async () => {
  const { checkout, detail, invalidate } = setup();
  const print = jest.fn(() => {
    const receipt = screen.getByRole('article', { name: 'Struk transaksi' });
    expect(receipt.parentElement).toHaveClass('printRoot');
    expect(receipt.parentElement?.parentElement).toBe(document.body);
    expect(within(receipt).getByText('Kopi Tercatat')).toBeInTheDocument();
    expect(within(receipt).getByText('Kasir: Kasir Tercatat')).toBeInTheDocument();
  });
  window.print = print;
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
  await waitFor(() => expect(pay()).toBeDisabled());
  expect(productButton).toBeDisabled();
  expect(increase()).toBeDisabled();
  expect(screen.getByRole('textbox', { name: 'Jumlah Kopi' })).toBeDisabled();
  expect(tender()).toBeDisabled();
  expect(qrisMethod()).toBeDisabled();
  expect(payment.getByRole('button', { name: 'Kembali' })).toBeDisabled();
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

  await waitFor(() => expect(dialog.getByRole('button', { name: 'Cetak Struk' })).toBeEnabled());
  expect(dialog.queryByRole('radio')).not.toBeInTheDocument();
  const printButton = dialog.getByRole('button', { name: 'Cetak Struk' });
  const newSaleButton = dialog.getByRole('button', { name: 'Transaksi Baru' });
  expect(printButton.parentElement).toBe(newSaleButton.parentElement);
  expect(print).not.toHaveBeenCalled();
  fireEvent.click(printButton);
  expect(print).toHaveBeenCalledTimes(1);
  fireEvent(window, new Event('afterprint'));
  expect(screen.queryByRole('article', { name: 'Struk transaksi' })).not.toBeInTheDocument();
  expect(dialog.getByText(transaction.invoiceNumber)).toBeInTheDocument();
  fireEvent.click(printButton);
  expect(print).toHaveBeenCalledTimes(2);
  fireEvent(window, new Event('afterprint'));
  expect(checkout).toHaveBeenCalledTimes(1);
  expect(detail).toHaveBeenCalledTimes(1);

  fireEvent.click(newSaleButton);
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Cari nama atau kode produk' })).toHaveFocus());
  expect(cartPay()).toBeDisabled();
  fireEvent.click(await catalogProduct());
  await openPayment();
  expect(tender()).toHaveValue('12.000');
});

test('confirms QRIS once and shows the invoice, payment method, and emphasized total', async () => {
  const { checkout, invalidate } = setup();
  let finish!: (result: typeof qrisSuccess) => void;
  checkout.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  fireEvent.click(await catalogProduct());
  await openPayment();
  fireEvent.click(qrisMethod());

  const confirm = pay();
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await waitFor(() => expect(checkout).toHaveBeenCalledTimes(1));
  expect(checkout.mock.calls[0][0]).toEqual({
    idempotencyKey: expect.stringMatching(/^[a-f0-9-]{36}$/),
    paymentMethod: 'qris',
    items: [{ productId: product.id, quantity: 1, expectedPrice: 12000 }],
  });
  expect(cashMethod()).toBeDisabled();
  expect(qrisMethod()).toBeDisabled();
  expect(increase()).toBeDisabled();
  expect(screen.getByText('1 item')).toBeInTheDocument();

  await act(async () => finish(qrisSuccess));
  const dialog = within(await screen.findByRole('dialog', { name: 'Pembayaran berhasil' }));
  expect(dialog.getByText(transaction.invoiceNumber)).toBeInTheDocument();
  expect(dialog.getByText('QRIS')).toBeInTheDocument();
  expect(dialog.getByRole('heading', { name: /Rp\s*12\.000/ })).toBeInTheDocument();
  expect(dialog.queryByText('Uang diterima')).not.toBeInTheDocument();
  expect(dialog.queryByText('Kembalian')).not.toBeInTheDocument();
  expect(screen.getByText('Keranjang masih kosong.')).toBeInTheDocument();
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['products'] });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['transactions'] });

  fireEvent.click(dialog.getByRole('button', { name: 'Transaksi Baru' }));
  fireEvent.click(await catalogProduct());
  await openPayment();
  expect(cashMethod()).toBeChecked();
  expect(tender()).toHaveValue('12.000');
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
  expect(tender()).toHaveValue('24.000');
  fireEvent.click(pay());

  expect(await screen.findByText(/Harga berubah untuk Kopi/)).toBeInTheDocument();
  const cartLine = within(screen.getByRole('region', { name: 'Keranjang' })).getByRole('listitem');
  expect(within(cartLine).getByText(/^Rp\s*36\.000$/, { selector: 'strong' })).toBeInTheDocument();
  expect(payment.getByText(/^Rp\s*36\.000$/)).toBeInTheDocument();
  expect(tender()).toHaveValue('24.000');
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
  expect(initial.paidAmount).toBe(24000);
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
    await retryPayment();
    expect(tender()).toHaveValue('20000');
    expect(tender()).toBeDisabled();
    expect(qrisMethod()).toBeDisabled();
    expect(payment.getByRole('button', { name: 'Uang Pas' })).toBeDisabled();
    expect(increase()).toBeDisabled();
    expect(screen.getByText('1 item')).toBeInTheDocument();
    if (kind === 'network error') {
      fireEvent.click(payment.getByRole('button', { name: 'Kembali' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(increase()).toBeDisabled();
      expect(screen.getByText(/Status pembayaran sebelumnya akan diperiksa/)).toBeInTheDocument();
      await openPayment(screen.getByRole('button', { name: 'Lanjutkan pembayaran' }));
      expect(tender()).toHaveValue('20000');
    }
    fireEvent.click(pay());

    expect(await screen.findByRole('dialog', { name: 'Pembayaran berhasil' })).toBeInTheDocument();
    expect(checkout).toHaveBeenCalledTimes(2);
    expect(checkout.mock.calls[1][0]).toEqual(checkout.mock.calls[0][0]);
  },
);

test('retries QRIS unchanged after a connection loss and retains the lock if the session expires', async () => {
  const { checkout, detail } = setup();
  const print = jest.fn();
  window.print = print;
  detail
    .mockResolvedValueOnce(response({ message: 'Unauthorized' }, 401))
    .mockResolvedValueOnce(response({ ...savedDetail, paymentMethod: 'qris', paidAmount: 12000, changeAmount: 0 }));
  checkout
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce(response({ message: 'Unauthorized' }, 401))
    .mockResolvedValueOnce(
      response(
        {
          details: {
            code: 'IDEMPOTENCY_CONFLICT',
            transaction: {
              ...transaction,
              paymentMethod: 'qris',
              paidAmount: 12000,
              changeAmount: 0,
            },
          },
        },
        409,
      ),
    );

  fireEvent.click(await catalogProduct());
  const payment = await openPayment();
  fireEvent.click(qrisMethod());
  fireEvent.click(pay());

  await retryPayment();
  expect(payment.getByText(/metode, nominal, dan isi keranjang yang sama/)).toBeInTheDocument();
  expect(cashMethod()).toBeDisabled();
  fireEvent.click(payment.getByRole('button', { name: 'Kembali' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(increase()).toBeDisabled();
  await openPayment(screen.getByRole('button', { name: 'Lanjutkan pembayaran' }), 'QRIS');

  fireEvent.click(await retryPayment());
  expect(await screen.findByText(/Akses kasir tidak tersedia/)).toBeInTheDocument();
  expect(cashMethod()).toBeDisabled();
  expect(increase()).toBeDisabled();
  expect(qrisMethod()).toBeChecked();
  fireEvent.click(await retryPayment());

  const receipt = within(await screen.findByRole('dialog', { name: 'Pembayaran berhasil' }));
  expect(receipt.getByText(/Pembayaran sebelumnya sudah tercatat/)).toBeInTheDocument();
  expect(receipt.getByText('QRIS')).toBeInTheDocument();
  expect(receipt.getByText(transaction.invoiceNumber)).toBeInTheDocument();
  expect(await receipt.findByText('Gagal memuat data struk.')).toBeInTheDocument();
  expect(receipt.getByRole('button', { name: 'Transaksi Baru' })).toBeEnabled();
  const printButton = receipt.getByRole('button', { name: 'Cetak Struk' });
  expect(printButton).toBeDisabled();
  fireEvent.click(receipt.getByRole('button', { name: 'Coba lagi' }));
  await waitFor(() => expect(printButton).toBeEnabled());
  fireEvent.click(printButton);
  expect(print).toHaveBeenCalledTimes(1);
  const printed = within(screen.getByRole('article', { name: 'Struk transaksi' }));
  expect(printed.getByText('Total dibayar')).toBeInTheDocument();
  expect(printed.queryByText('Kembalian')).not.toBeInTheDocument();
  fireEvent(window, new Event('afterprint'));
  expect(detail).toHaveBeenCalledTimes(2);
  expect(checkout).toHaveBeenCalledTimes(3);
  const requests = checkout.mock.calls.map(([request]) => request);
  expect(requests).toEqual([requests[0], requests[0], requests[0]]);
});

test.each(['price', 'stock'] as const)(
  'shows QRIS reconciliation guidance when a retry resolves to a %s conflict',
  async (kind) => {
    const { checkout } = setup();
    checkout.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(
      response(
        {
          details:
            kind === 'price'
              ? { code: 'PRICE_CHANGED', products: [{ productId: product.id, price: 18000 }] }
              : { code: 'INSUFFICIENT_STOCK', products: [{ productId: product.id, availableStock: 0 }] },
        },
        409,
      ),
    );
    fireEvent.click(await catalogProduct());
    const payment = await openPayment();
    fireEvent.click(qrisMethod());
    fireEvent.click(pay());
    fireEvent.click(await retryPayment());

    const failure = await screen.findByText(/Transaksi belum berhasil dicatat/);
    expect(failure).toHaveTextContent(kind === 'price' ? /Harga berubah/ : /Stok tidak mencukupi/);
    expect(failure).toHaveTextContent(/selisih pembayaran atau pengembalian dana secara manual/);
    expect(qrisMethod()).toBeChecked();
    expect(cashMethod()).toBeEnabled();
    expect(screen.getByText('1 item')).toBeInTheDocument();
    expect(payment.getByText(kind === 'price' ? /^Rp\s*18\.000$/ : /^Rp\s*12\.000$/)).toBeInTheDocument();
    expect(checkout).toHaveBeenCalledTimes(2);
    expect(checkout.mock.calls[1][0]).toEqual(checkout.mock.calls[0][0]);

    if (kind === 'price') {
      checkout.mockResolvedValueOnce(
        response({ ...transaction, paymentMethod: 'qris', total: 18000, paidAmount: 18000, changeAmount: 0 }),
      );
      fireEvent.click(pay());
      expect(await screen.findByRole('dialog', { name: 'Pembayaran berhasil' })).toBeInTheDocument();
      const [reconfirmed] = checkout.mock.calls[2];
      expect(reconfirmed.idempotencyKey).not.toBe(checkout.mock.calls[0][0].idempotencyKey);
      expect(reconfirmed.items).toEqual([{ productId: product.id, quantity: 1, expectedPrice: 18000 }]);
    }
  },
);
