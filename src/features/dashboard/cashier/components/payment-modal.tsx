import { WalletOutlined } from '@ant-design/icons';
import { Alert, Button, Input, Modal, Radio, Typography } from 'antd';
import Image from 'next/image';
import { formatRupiah } from '@/utils/format-money';
import { isCashAmount } from '../utils/cash-payment';
import type { useCheckout } from '../hooks/use-checkout';
import styles from '../styles.module.scss';

const QRIS_IMAGE_PATH = '/images/qris.png';

type PaymentModalProps = {
  open: boolean;
  checkout: ReturnType<typeof useCheckout>;
  total: number;
  scanPending: boolean;
  onClose: () => void;
  onPay: () => void;
};

export default function PaymentModal({ open, checkout, total, scanPending, onClose, onPay }: PaymentModalProps) {
  const {
    paymentMethod,
    changePaymentMethod,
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
  const isCash = paymentMethod === 'cash';
  const invalidTender = tender !== '' && paidAmount === null;
  const retry = failure?.retry === true;
  const invalidTotal = !isCashAmount(total);
  const shortfall = balance !== null && balance < 0;
  const confirmationLabel = isCash ? 'Konfirmasi pembayaran' : 'Konfirmasi Pembayaran';

  return (
    <Modal
      className={styles.paymentModal}
      title={
        <div className={styles.paymentTitle}>
          <WalletOutlined aria-hidden="true" />
          {isCash ? 'Pembayaran Tunai' : 'Pembayaran QRIS'}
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
        <div role="radiogroup" aria-label="Metode pembayaran">
          <Radio.Group
            className={styles.paymentMethods}
            name="cashier-payment-method"
            value={paymentMethod}
            disabled={locked}
            block
            onChange={({ target: { value } }) => {
              if (value === 'cash' || value === 'qris') changePaymentMethod(value);
            }}
          >
            <Radio.Button value="cash">Tunai</Radio.Button>
            <Radio.Button value="qris">QRIS</Radio.Button>
          </Radio.Group>
        </div>
        <dl className={styles.cartSummary}>
          <div className={styles.total}>
            <dt>Total pembayaran</dt>
            <dd>
              <strong>{formatRupiah(total)}</strong>
            </dd>
          </div>
        </dl>
        {isCash ? (
          <>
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
          </>
        ) : (
          <div className={styles.qrisPayment}>
            <Image
              src={QRIS_IMAGE_PATH}
              alt="QRIS DEMO, tidak dapat digunakan untuk pembayaran"
              width={512}
              height={512}
              unoptimized
            />
            <Typography.Text>
              Pastikan pembayaran sudah diterima dan nominalnya sesuai sebelum melakukan konfirmasi.
            </Typography.Text>
          </div>
        )}
        {invalidTotal && <Typography.Text type="danger">Total melebihi batas nominal transaksi.</Typography.Text>}
        {failure && (
          <Alert
            type="error"
            showIcon
            message={failure.message}
            description={
              retry &&
              'Status transaksi belum diketahui. Coba lagi untuk memeriksa pembayaran dengan metode, nominal, dan isi keranjang yang sama.'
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
            disabled={isPending || scanPending || (!retry && !canPay)}
            onClick={onPay}
          >
            {isPending ? 'Memproses pembayaran…' : retry ? 'Coba lagi pembayaran' : confirmationLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
