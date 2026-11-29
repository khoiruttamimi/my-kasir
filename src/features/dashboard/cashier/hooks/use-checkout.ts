import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { CheckoutRequest, Transaction } from '@/models/transaction';
import { ApiError } from '@/utils/api';
import { formatRupiah } from '@/utils/format-money';
import { CheckoutTimeout, createCheckout, getCheckoutConflict, type CheckoutResult } from '../api/checkout.api';
import { getCashBalance, getQuickCashOptions, isCashAmount, parseCashAmount } from '../utils/cash-payment';
import type { useCashierCart } from './use-cashier-cart';

type CheckoutCart = Pick<
  ReturnType<typeof useCashierCart>,
  'lines' | 'grandTotal' | 'clear' | 'updatePrices' | 'updateStocks'
>;

export function useCheckout({ lines, grandTotal, clear, updatePrices, updateStocks }: CheckoutCart) {
  const [paymentMethod, setPaymentMethod] = useState<Transaction['paymentMethod']>('cash');
  const [enteredTender, setEnteredTender] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ message: string; retry: boolean } | null>(null);
  const [receipt, setReceipt] = useState<CheckoutResult | null>(null);
  const unconfirmedRequest = useRef<CheckoutRequest | null>(null);
  const inFlight = useRef(false);
  const queryClient = useQueryClient();
  const { mutateAsync, isPending } = useMutation({
    mutationFn: createCheckout,
    networkMode: 'always',
    retry: false,
  });

  const quickOptions = getQuickCashOptions(grandTotal);
  const tender =
    enteredTender ??
    (lines.length > 0 && isCashAmount(grandTotal) ? formatRupiah(grandTotal, { currency: false }) : '');
  const paidAmount = parseCashAmount(tender);
  const balance = getCashBalance(grandTotal, paidAmount);
  const canPay =
    lines.length > 0 && (paymentMethod === 'cash' ? balance !== null && balance >= 0 : isCashAmount(grandTotal));
  const isLocked = () => inFlight.current || unconfirmedRequest.current !== null || receipt !== null;

  function changePaymentMethod(value: Transaction['paymentMethod']) {
    if (!isLocked()) setPaymentMethod(value);
  }

  function changeTender(value: string) {
    if (!isLocked()) setEnteredTender(value);
  }

  function chooseTender(value: number) {
    if (isCashAmount(value)) changeTender(formatRupiah(value, { currency: false }));
  }

  async function submit() {
    if (inFlight.current || receipt) return;
    const previous = unconfirmedRequest.current;
    let request = previous;
    if (!request) {
      if (!canPay || (paymentMethod === 'cash' && paidAmount === null)) return;
      const items = lines.map(({ productId, quantity, unitPrice }) => ({
        productId,
        quantity,
        expectedPrice: unitPrice,
      }));
      const idempotencyKey = crypto.randomUUID();
      request =
        paymentMethod === 'cash' && paidAmount !== null
          ? { idempotencyKey, items, paymentMethod, paidAmount }
          : { idempotencyKey, items, paymentMethod: 'qris' };
    }

    inFlight.current = true;
    // Keep the submitted amount if the server returns a corrected total.
    if (request.paymentMethod === 'cash') setEnteredTender(tender);
    try {
      setReceipt(await mutateAsync(request));
      clear();
      setEnteredTender(null);
      setPaymentMethod('cash');
      setFailure(null);
      unconfirmedRequest.current = null;
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['transactions'] });
    } catch (error) {
      const conflict = getCheckoutConflict(error);
      const nameFor = (id: string) => lines.find((line) => line.productId === id)?.name ?? id;
      let message: string;
      let retry = false;

      switch (conflict?.code) {
        case 'PRICE_CHANGED': {
          updatePrices(conflict.products);
          const changes = conflict.products.map(
            ({ productId, price }) => `${nameFor(productId)} ${formatRupiah(price)}`,
          );
          message = `Harga berubah untuk ${changes.join(', ')}. Periksa total baru sebelum membayar.`;
          break;
        }
        case 'INSUFFICIENT_STOCK': {
          updateStocks(conflict.products);
          const shortages = conflict.products.map(
            ({ productId, availableStock }) => `${nameFor(productId)} (${availableStock} tersedia)`,
          );
          message = `Stok tidak mencukupi untuk ${shortages.join(', ')}. Sesuaikan jumlah di keranjang.`;
          break;
        }
        case 'PRODUCT_UNAVAILABLE':
          updateStocks(conflict.productIds.map((productId) => ({ productId, availableStock: 0 })));
          message = `${conflict.productIds.map(nameFor).join(', ')} sudah tidak tersedia. Hapus dari keranjang.`;
          break;
        default:
          if (error instanceof ApiError && [400, 401, 403].includes(error.status)) {
            // A request rejected before checking the key cannot resolve an earlier attempt.
            retry = previous !== null;
            message =
              error.status === 400
                ? 'Pembayaran ditolak. Periksa keranjang dan nominal pembayaran.'
                : 'Akses kasir tidak tersedia. Periksa sesi Anda.';
          } else {
            retry = true;
            if (error instanceof CheckoutTimeout) message = 'Pembayaran melebihi batas waktu.';
            else if (error instanceof TypeError) message = 'Koneksi terputus saat memproses pembayaran.';
            else message = 'Pembayaran belum dapat dikonfirmasi.';
          }
      }

      if (request.paymentMethod === 'qris' && conflict && conflict.code !== 'IDEMPOTENCY_CONFLICT') {
        message +=
          ' Transaksi belum berhasil dicatat. Jika pelanggan sudah membayar QRIS, selesaikan selisih pembayaran atau pengembalian dana secara manual sebelum konfirmasi ulang.';
      }
      unconfirmedRequest.current = retry ? request : null;
      setFailure({ message, retry });
      if (conflict && conflict.code !== 'IDEMPOTENCY_CONFLICT') {
        void queryClient.invalidateQueries({ queryKey: ['products'] });
      }
    } finally {
      inFlight.current = false;
    }
  }

  return {
    paymentMethod,
    changePaymentMethod,
    tender,
    paidAmount,
    balance,
    quickOptions,
    canPay,
    isPending,
    isSubmitting: () => inFlight.current,
    isLocked,
    locked: isPending || failure?.retry === true || receipt !== null,
    failure,
    receipt,
    changeTender,
    chooseTender,
    formatTender: () => {
      if (enteredTender !== null && paidAmount !== null) chooseTender(paidAmount);
    },
    submit,
    closeReceipt: () => setReceipt(null),
  };
}
