import { WalletOutlined } from '@ant-design/icons';
import { Alert, Button, Input, Modal, Typography } from 'antd';
import { formatRupiah } from '@/utils/format-money';
import { isCashAmount } from '../cash-payment';
import type { useCashCheckout } from '../hooks/use-cash-checkout';
import styles from '../styles.module.scss';

type CashPaymentModalProps = {
  open: boolean;
  checkout: ReturnType<typeof useCashCheckout>;
  total: number;
  scanPending: boolean;
  onClose: () => void;
  onPay: () => void;
};

export default function CashPaymentModal({
  open,
  checkout,
  total,
  scanPending,
  onClose,
  onPay,
}: CashPaymentModalProps) {
  const {
    tender,
    paidAmount,
    balance,
    quickOptions,
    canPay,
    locked,
    isPending,
    failure,
    changeTender,
    chooseTender,
    formatTender,
  } = checkout;
  const invalidTender = tender !== '' && paidAmount === null;
  const retry = failure?.retry === true;
  const invalidTotal = !isCashAmount(total);
  const shortfall = balance !== null && balance < 0;

  return (
    <Modal
      className={styles.paymentModal}
      title={
        <div className={styles.paymentTitle}>
          <WalletOutlined aria-hidden="true" />
          Pembayaran Tunai
        </div>
      }
      open={open}
      onCancel={onClose}
      footer={null}
      width={460}
      centered
      destroyOnHidden
      closable={!isPending}
      keyboard={!isPending}
      maskClosable={false}
    >
      <div className={styles.payment} aria-busy={isPending}>
        <dl className={styles.cartSummary}>
          <div className={styles.total}>
            <dt>Total pembayaran</dt>
            <dd>
              <strong>{formatRupiah(total)}</strong>
            </dd>
          </div>
        </dl>
        <div className={styles.paymentField}>
          <label htmlFor="cashier-tender">Uang diterima</label>
          <Input
            id="cashier-tender"
            size="large"
            prefix="Rp"
            placeholder="0"
            inputMode="numeric"
            autoComplete="off"
            value={tender}
            disabled={locked}
            status={invalidTender ? 'error' : undefined}
            aria-invalid={invalidTender}
            aria-describedby={invalidTender ? 'cashier-tender-error' : undefined}
            onChange={(event) => changeTender(event.target.value)}
            onBlur={formatTender}
          />
          {invalidTender && (
            <Typography.Text id="cashier-tender-error" type="danger">
              Masukkan nominal Rupiah dalam bilangan bulat yang valid.
            </Typography.Text>
          )}
          {invalidTotal && <Typography.Text type="danger">Total melebihi batas nominal transaksi.</Typography.Text>}
        </div>
        <div className={styles.cashOptions}>
          <Button
            className={styles.exactCash}
            aria-pressed={paidAmount === total}
            disabled={locked || invalidTotal}
            onClick={() => chooseTender(total)}
          >
            Uang Pas
          </Button>
          {quickOptions.map((option) => (
            <Button
              key={option}
              aria-pressed={paidAmount === option}
              disabled={locked}
              onClick={() => chooseTender(option)}
            >
              {formatRupiah(option)}
            </Button>
          ))}
        </div>
        <div className={styles.cashBalance} data-shortfall={shortfall} role="status">
          <span>{shortfall ? 'Kekurangan' : 'Kembalian'}</span>
          <strong>{balance === null ? '—' : formatRupiah(Math.abs(balance))}</strong>
        </div>
        {failure && (
          <Alert
            type="error"
            showIcon
            message={failure.message}
            description={
              retry &&
              'Kamu bisa mengubah nominal atau isi keranjang. Saat dicoba lagi, invoice sebelumnya akan ditampilkan jika pembayaran sudah tercatat.'
            }
          />
        )}
        <div className={styles.paymentActions}>
          <Button className={styles.backToCart} size="large" disabled={isPending} onClick={onClose}>
            Kembali ke keranjang
          </Button>
          <Button
            type="primary"
            className={styles.payButton}
            size="large"
            loading={isPending}
            disabled={locked || scanPending || !canPay}
            onClick={onPay}
          >
            {isPending ? 'Memproses pembayaran…' : retry ? 'Coba lagi pembayaran' : 'Konfirmasi pembayaran'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
