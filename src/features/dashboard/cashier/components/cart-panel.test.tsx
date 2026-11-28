/** @jest-environment jsdom */
import '@testing-library/jest-dom/jest-globals';
import { afterAll, beforeAll, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App, Button } from 'antd';
import CartPanel from './cart-panel';
import { useCashierCart } from '../hooks/use-cashier-cart';

beforeAll(() => {
  const getComputedStyle = window.getComputedStyle.bind(window);
  // jsdom cannot measure the pseudo-element Ant Design uses for modal scrollbar sizing.
  jest.spyOn(window, 'getComputedStyle').mockImplementation((element) => getComputedStyle(element));
});

afterAll(() => {
  jest.restoreAllMocks();
});

function CartExample() {
  const { addProduct, ...cart } = useCashierCart();

  return (
    <App>
      <Button onClick={() => addProduct({ id: 'tea', name: 'Teh', price: 12000, stock: 2 })}>Pilih Teh</Button>
      <Button onClick={() => addProduct({ id: 'coffee', name: 'Kopi', price: 8000, stock: 1 })}>Pilih Kopi</Button>
      <CartPanel {...cart} />
    </App>
  );
}

test('shows edge shadows only where more items can be scrolled into view', () => {
  render(<CartExample />);
  fireEvent.click(screen.getByRole('button', { name: 'Pilih Teh' }));
  fireEvent.click(screen.getByRole('button', { name: 'Pilih Kopi' }));
  const scrollArea = screen.getByRole('region', { name: 'Daftar produk di keranjang' });
  const frame = scrollArea.parentElement;

  expect(frame).not.toHaveAttribute('data-scroll-above');
  expect(frame).not.toHaveAttribute('data-scroll-below');
  expect(scrollArea).toHaveAttribute('tabindex', '-1');

  Object.defineProperties(scrollArea, {
    clientHeight: { value: 100 },
    scrollHeight: { value: 220 },
  });

  fireEvent.scroll(scrollArea);
  expect(frame).not.toHaveAttribute('data-scroll-above');
  expect(frame).toHaveAttribute('data-scroll-below');
  expect(scrollArea).toHaveAttribute('tabindex', '0');

  scrollArea.scrollTop = 60;
  fireEvent.scroll(scrollArea);
  expect(frame).toHaveAttribute('data-scroll-above');
  expect(frame).toHaveAttribute('data-scroll-below');

  scrollArea.scrollTop = 120;
  fireEvent.scroll(scrollArea);
  expect(frame).toHaveAttribute('data-scroll-above');
  expect(frame).not.toHaveAttribute('data-scroll-below');
});

test('shows the unit price and subtotal, updates quantity, and removes a line immediately', () => {
  render(<CartExample />);
  fireEvent.click(screen.getByRole('button', { name: 'Pilih Teh' }));
  fireEvent.click(screen.getByRole('button', { name: 'Pilih Kopi' }));
  const panel = within(screen.getByRole('region', { name: 'Keranjang' }));
  const teaRow = within(panel.getAllByRole('listitem')[0]);
  const decrease = panel.getByRole('button', { name: 'Kurangi jumlah Teh' });
  const increase = panel.getByRole('button', { name: 'Tambah jumlah Teh' });
  expect(decrease).toBeDisabled();
  expect(panel.getByRole('button', { name: 'Tambah jumlah Kopi' })).toBeDisabled();
  expect(panel.getByText('Batas stok tercapai (1 tersedia).')).toBeInTheDocument();

  expect(increase).toBeEnabled();
  fireEvent.click(increase);
  expect(increase).toBeDisabled();
  const teaWarning = 'Batas stok tercapai (2 tersedia).';
  expect(panel.getByText(teaWarning)).toBeInTheDocument();
  expect(decrease).toBeEnabled();
  expect(teaRow.getByText(/^Rp\s*12\.000$/)).toHaveTextContent(/@\s*Rp\s*12\.000/);
  expect(teaRow.getByText(/^Rp\s*24\.000$/)).toBeInTheDocument();
  expect(panel.getByText(/Rp\s*32\.000/)).toBeInTheDocument();

  fireEvent.click(decrease);
  expect(decrease).toBeDisabled();
  expect(increase).toBeEnabled();
  expect(panel.queryByText(teaWarning)).not.toBeInTheDocument();
  expect(panel.getByText(/Rp\s*20\.000/)).toBeInTheDocument();

  fireEvent.click(panel.getByRole('button', { name: 'Hapus Teh' }));
  expect(panel.queryByText('Teh')).not.toBeInTheDocument();
  expect(panel.getByText('Kopi')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('commits typed quantities on Enter or blur, caps stock, and preserves quantity for invalid input', () => {
  render(<CartExample />);
  fireEvent.click(screen.getByRole('button', { name: 'Pilih Teh' }));
  const panel = within(screen.getByRole('region', { name: 'Keranjang' }));
  const quantity = panel.getByRole('textbox', { name: 'Jumlah Teh' });

  fireEvent.change(quantity, { target: { value: '8' } });
  fireEvent.blur(quantity);
  expect(quantity).toHaveValue('2');
  expect(panel.getByText('Batas stok tercapai (2 tersedia).')).toBeInTheDocument();
  expect(panel.getByText(/^Rp\s*24\.000$/, { selector: 'dd strong' })).toBeInTheDocument();

  fireEvent.change(quantity, { target: { value: '1.5' } });
  fireEvent.keyDown(quantity, { key: 'Enter' });
  fireEvent.keyUp(quantity, { key: 'Enter' });
  expect(quantity).toHaveValue('2');

  fireEvent.change(quantity, { target: { value: '1' } });
  fireEvent.keyDown(quantity, { key: 'Enter' });
  fireEvent.keyUp(quantity, { key: 'Enter' });
  expect(quantity).toHaveValue('1');
  expect(panel.getByText(/^Rp\s*12\.000$/, { selector: 'dd strong' })).toBeInTheDocument();
  expect(panel.queryByText('Batas stok tercapai (2 tersedia).')).not.toBeInTheDocument();
});

test('cancel preserves items and confirming clear shows an empty cart with zero totals', async () => {
  render(<CartExample />);
  fireEvent.click(screen.getByRole('button', { name: 'Pilih Kopi' }));
  fireEvent.click(screen.getByRole('button', { name: 'Pilih Teh' }));
  const panel = within(screen.getByRole('region', { name: 'Keranjang' }));
  const clear = panel.getByRole('button', { name: 'Kosongkan keranjang' });

  fireEvent.click(clear);
  const firstDialog = await screen.findByRole('dialog');
  expect(firstDialog).toHaveTextContent('Kosongkan keranjang?');
  fireEvent.click(within(firstDialog).getByRole('button', { name: 'Batal' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(panel.getByText('Kopi')).toBeInTheDocument();
  expect(panel.getByText('Teh')).toBeInTheDocument();

  fireEvent.click(clear);
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Kosongkan' }));
  expect(await panel.findByText('Keranjang masih kosong.')).toBeInTheDocument();
  expect(panel.queryByRole('listitem')).not.toBeInTheDocument();
  expect(panel.getByText('0', { selector: 'dd' })).toBeInTheDocument();
  expect(panel.getByText(/^Rp\s*0$/)).toBeInTheDocument();
  expect(clear).toBeDisabled();
});
