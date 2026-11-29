import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { CashCheckoutRequest } from '@/models/transaction';
import { ApiError } from '@/utils/api';
import { formatRupiah } from '@/utils/format-money';
import {
  CheckoutTimeout,
  createCashCheckout,
  getCheckoutConflict,
  type CashCheckoutResult,
} from '../api/cash-checkout.api';
import { getCashBalance, getQuickCashOptions, isCashAmount, parseCashAmount } from '../cash-payment';
import type { useCashierCart } from './use-cashier-cart';

type CheckoutCart = Pick<
  ReturnType<typeof useCashierCart>,
  'lines' | 'grandTotal' | 'clear' | 'updatePrices' | 'updateStocks'
>;

export function useCashCheckout({ lines, grandTotal, clear, updatePrices, updateStocks }: CheckoutCart) {
  const [enteredTender, setEnteredTender] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ message: string; retry: boolean } | null>(null);
  const [receipt, setReceipt] = useState<CashCheckoutResult | null>(null);
  const unconfirmedKey = useRef<string | null>(null);
  const inFlight = useRef(false);
  const queryClient = useQueryClient();
  const { mutateAsync, isPending } = useMutation({
    mutationFn: createCashCheckout,
    networkMode: 'always',
    retry: false,
  });

  const quickOptions = getQuickCashOptions(grandTotal);
  const defaultTender = quickOptions[0] ?? grandTotal;
  const tender =
    enteredTender ??
    (lines.length > 0 && isCashAmount(defaultTender) ? formatRupiah(defaultTender, { currency: false }) : '');
  const paidAmount = parseCashAmount(tender);
  const balance = getCashBalance(grandTotal, paidAmount);
  const canPay = lines.length > 0 && balance !== null && balance >= 0;
  const isLocked = () => inFlight.current || receipt !== null;

  function changeTender(value: string) {
    if (!isLocked()) setEnteredTender(value);
  }

  function chooseTender(value: number) {
    if (isCashAmount(value)) changeTender(formatRupiah(value, { currency: false }));
  }

  async function submit() {
    if (isLocked() || !canPay || paidAmount === null) return;
    const previousKey = unconfirmedKey.current;
    const request: CashCheckoutRequest = {
      idempotencyKey: previousKey ?? crypto.randomUUID(),
      paymentMethod: 'cash',
      paidAmount,
      items: lines.map(({ productId, quantity, unitPrice }) => ({ productId, quantity, expectedPrice: unitPrice })),
    };

    inFlight.current = true;
    // Keep the submitted amount if the server returns a corrected total.
    setEnteredTender(tender);
    setFailure(null);
    try {
      setReceipt(await mutateAsync(request));
      clear();
      setEnteredTender(null);
      unconfirmedKey.current = null;
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['transactions'] });
    } catch (error) {
      const conflict = getCheckoutConflict(error);
      const nameFor = (id: string) => lines.find((line) => line.productId === id)?.name ?? id;
      let message: string;
      let retry = previousKey !== null;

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

      if (retry) unconfirmedKey.current = request.idempotencyKey;
      setFailure({ message, retry });
      if (conflict && conflict.code !== 'IDEMPOTENCY_CONFLICT') {
        void queryClient.invalidateQueries({ queryKey: ['products'] });
      }
    } finally {
      inFlight.current = false;
    }
  }

  return {
    tender,
    paidAmount,
    balance,
    quickOptions,
    canPay,
    isPending,
    isSubmitting: () => inFlight.current,
    isLocked,
    locked: isPending || receipt !== null,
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
