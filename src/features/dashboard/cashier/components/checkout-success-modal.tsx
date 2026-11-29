import { CheckCircleFilled } from '@ant-design/icons';
import { Alert, Button, Modal, Typography } from 'antd';
import { formatRupiah } from '@/utils/format-money';
import type { CashCheckoutResult } from '../api/cash-checkout.api';
import styles from '../styles.module.scss';

export default function CheckoutSuccessModal({
  receipt: { transaction, recovered },
  onNewSale,
}: {
  receipt: CashCheckoutResult;
  onNewSale: () => void;
}) {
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
        <Button className={styles.payButton} type="primary" size="large" block onClick={onNewSale}>
          Transaksi Baru
        </Button>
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
        <span>Kembalian</span>
        <Typography.Title level={2}>{formatRupiah(transaction.changeAmount)}</Typography.Title>
      </div>
      <dl className={styles.receiptSummary}>
        <div>
          <dt>Nomor invoice</dt>
          <dd>{transaction.invoiceNumber}</dd>
        </div>
        <div>
          <dt>Total pembayaran</dt>
          <dd>{formatRupiah(transaction.total)}</dd>
        </div>
        <div>
          <dt>Uang diterima</dt>
          <dd>{formatRupiah(transaction.paidAmount)}</dd>
        </div>
      </dl>
    </Modal>
  );
}
