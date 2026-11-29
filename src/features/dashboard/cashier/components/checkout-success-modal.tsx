import { CheckCircleFilled } from '@ant-design/icons';
import { Alert, Button, Modal, Typography } from 'antd';
import ReceiptPrintAction from '@/components/transaction-receipt/receipt-print-action';
import { useGetTransaction } from '@/features/dashboard/transactions/hooks/use-transactions';
import { formatRupiah } from '@/utils/format-money';
import type { CheckoutResult } from '../api/checkout.api';
import styles from '../styles.module.scss';

export default function CheckoutSuccessModal({
  receipt: { transaction, recovered },
  onNewSale,
}: {
  receipt: CheckoutResult;
  onNewSale: () => void;
}) {
  const isCash = transaction.paymentMethod === 'cash';
  const detail = useGetTransaction(transaction.id);

  return (
    <Modal
      className={styles.receiptModal}
      width={440}
      open
      centered
      closable={false}
      maskClosable={false}
      keyboard={false}
      title={
        <div className={styles.receiptTitle}>
          <span className={styles.receiptIcon}>
            <CheckCircleFilled aria-hidden="true" />
          </span>
          Pembayaran berhasil
        </div>
      }
      footer={
        <div className={styles.receiptActions}>
          <ReceiptPrintAction
            transaction={detail.error ? undefined : detail.data}
            size="large"
            loading={detail.isPending}
          />
          <Button className={styles.payButton} type="primary" size="large" onClick={onNewSale}>
            Transaksi Baru
          </Button>
        </div>
      }
    >
      {recovered && (
        <Alert
          type="info"
          showIcon
          message="Pembayaran sebelumnya sudah tercatat. Invoice ini mengikuti nominal dan keranjang yang saat itu dikonfirmasi."
        />
      )}
      <div className={styles.receiptChange}>
        <span>{isCash ? 'Kembalian' : 'Total pembayaran'}</span>
        <Typography.Title level={2}>
          {formatRupiah(isCash ? transaction.changeAmount : transaction.total)}
        </Typography.Title>
      </div>
      <dl className={styles.receiptSummary}>
        <div>
          <dt>Nomor invoice</dt>
          <dd>{transaction.invoiceNumber}</dd>
        </div>
        {isCash ? (
          <>
            <div>
              <dt>Total pembayaran</dt>
              <dd>{formatRupiah(transaction.total)}</dd>
            </div>
            <div>
              <dt>Uang diterima</dt>
              <dd>{formatRupiah(transaction.paidAmount)}</dd>
            </div>
          </>
        ) : (
          <div>
            <dt>Metode pembayaran</dt>
            <dd>QRIS</dd>
          </div>
        )}
      </dl>
      {detail.error && (
        <Alert
          type="error"
          showIcon
          message="Gagal memuat data struk."
          action={
            <Button size="small" loading={detail.isFetching} onClick={() => detail.refetch()}>
              Coba lagi
            </Button>
          }
        />
      )}
    </Modal>
  );
}
