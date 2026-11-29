import type { Transaction } from '@/models/transaction';
import { formatDateTime } from '@/utils/format-date';
import { formatRupiah } from '@/utils/format-money';
import styles from './styles.module.scss';

export default function Receipt({ transaction }: { transaction: Transaction }) {
  const { invoiceNumber, createdAt, userName, items, total, paymentMethod, paidAmount, changeAmount } = transaction;
  const isCash = paymentMethod === 'cash';

  return (
    <article className={styles.receipt} aria-label="Struk transaksi" lang="id">
      <header className={styles.header}>
        <h2>MY KASIR</h2>
        <p>Invoice {invoiceNumber}</p>
        <p>
          <time dateTime={createdAt}>{formatDateTime(createdAt)}</time>
        </p>
        <p>Kasir: {userName}</p>
      </header>

      <ul className={styles.items} role="list" aria-label="Daftar produk">
        {items.map(({ productId, productName, quantity, price, subtotal }, position) => (
          <li key={`${productId}-${position}`} className={styles.item}>
            <p>{productName}</p>
            <div className={styles.row}>
              <span>
                {quantity} × {formatRupiah(price)}
              </span>
              <strong className={styles.amount}>{formatRupiah(subtotal)}</strong>
            </div>
          </li>
        ))}
      </ul>

      <div className={styles.summary}>
        <dl className={styles.payment}>
          <div className={`${styles.row} ${styles.total}`}>
            <dt>Total pembayaran</dt>
            <dd className={styles.amount}>{formatRupiah(total)}</dd>
          </div>
          <div className={styles.row}>
            <dt>Metode pembayaran</dt>
            <dd className={styles.amount}>{isCash ? 'Tunai' : 'QRIS'}</dd>
          </div>
          <div className={styles.row}>
            <dt>{isCash ? 'Uang diterima' : 'Total dibayar'}</dt>
            <dd className={styles.amount}>{formatRupiah(paidAmount)}</dd>
          </div>
          {isCash && (
            <div className={styles.row}>
              <dt>Kembalian</dt>
              <dd className={styles.amount}>{formatRupiah(changeAmount)}</dd>
            </div>
          )}
        </dl>

        <footer className={styles.footer}>
          <p>Terima kasih</p>
          <p>Selamat datang kembali!</p>
        </footer>
      </div>
    </article>
  );
}
