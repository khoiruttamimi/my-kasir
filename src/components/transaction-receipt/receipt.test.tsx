/** @jest-environment jsdom */
import '@testing-library/jest-dom/jest-globals';
import { expect, test } from '@jest/globals';
import { render, screen, within } from '@testing-library/react';
import type { Transaction } from '@/models/transaction';
import Receipt from './receipt';

const transaction: Transaction = {
  id: 'saved-transaction',
  invoiceNumber: 'INV-20261129-000123',
  createdAt: '2026-11-28T18:45:00.000Z',
  userId: 'historical-cashier',
  userName: 'Kasir Lama',
  items: [{ productId: 'historical-product', productName: 'Kopi Susu', quantity: 2, price: 12500, subtotal: 25000 }],
  subtotal: 25000,
  total: 25000,
  paymentMethod: 'cash',
  paidAmount: 30000,
  changeAmount: 5000,
};

test('renders a cash receipt with the saved snapshots, Rupiah, and the Jakarta calendar date', () => {
  render(<Receipt transaction={transaction} />);

  expect(screen.getByRole('heading', { name: 'MY KASIR' })).toBeInTheDocument();
  expect(screen.getByText('Invoice INV-20261129-000123')).toBeInTheDocument();
  expect(screen.getByText('29 Nov 2026, 01.45 WIB')).toHaveAttribute('dateTime', transaction.createdAt);
  expect(screen.getByText('Kasir: Kasir Lama')).toBeInTheDocument();
  const item = within(screen.getByRole('listitem'));
  expect(item.getByText('Kopi Susu')).toBeInTheDocument();
  expect(item.getByText(/^2 × Rp\s*12\.500$/)).toBeInTheDocument();
  expect(item.getByText(/^Rp\s*25\.000$/)).toBeInTheDocument();
  expect(screen.getByText('Total pembayaran').parentElement).toHaveTextContent(/Rp\s*25\.000/);
  expect(screen.getByText('Metode pembayaran').parentElement).toHaveTextContent('Tunai');
  expect(screen.getByText('Uang diterima').parentElement).toHaveTextContent(/Rp\s*30\.000/);
  expect(screen.getByText('Kembalian').parentElement).toHaveTextContent(/Rp\s*5\.000/);
  expect(screen.getByText('Terima kasih')).toBeInTheDocument();
  expect(screen.getByText('Selamat datang kembali!')).toBeInTheDocument();
});

test('renders QRIS with total paid and excludes cash fields', () => {
  render(<Receipt transaction={{ ...transaction, paymentMethod: 'qris', paidAmount: 25000, changeAmount: 0 }} />);

  expect(screen.getByText('Metode pembayaran').parentElement).toHaveTextContent('QRIS');
  expect(screen.getByText('Total pembayaran').parentElement).toHaveTextContent(/Rp\s*25\.000/);
  expect(screen.getByText('Total dibayar').parentElement).toHaveTextContent(/Rp\s*25\.000/);
  expect(screen.queryByText('Uang diterima')).not.toBeInTheDocument();
  expect(screen.queryByText('Kembalian')).not.toBeInTheDocument();
});

test('renders every saved item in order and keeps the full text of long product names', () => {
  const longName = 'NamaSangatPanjang'.repeat(15);
  const items = Array.from({ length: 80 }, (_, position) => ({
    ...transaction.items[0],
    productId: String(position),
    productName: position === 0 ? longName : `Produk lama ${position + 1}`,
  }));
  render(<Receipt transaction={{ ...transaction, items }} />);

  const printedItems = within(screen.getByRole('list', { name: 'Daftar produk' })).getAllByRole('listitem');
  expect(printedItems).toHaveLength(80);
  expect(within(printedItems[0]).getByText(longName)).toBeInTheDocument();
  expect(within(printedItems[79]).getByText('Produk lama 80')).toBeInTheDocument();
  expect(screen.getByText('Selamat datang kembali!')).toBeInTheDocument();
});
