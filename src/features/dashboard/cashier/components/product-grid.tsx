import { PlusOutlined } from '@ant-design/icons';
import { Alert, Button, Empty, Spin } from 'antd';
import { formatRupiah } from '@/utils/format-money';
import type { CashierProduct } from '../hooks/use-cashier-products';
import styles from '../styles.module.scss';

type ProductGridProps = {
  products?: CashierProduct[];
  loading?: boolean;
  disabled?: boolean;
  onRetry?: () => void;
  onSelect: (product: CashierProduct) => void;
};

export default function ProductGrid({ products = [], loading, disabled, onRetry, onSelect }: ProductGridProps) {
  if (loading) {
    return (
      <div className={styles.loading} role="status">
        <Spin aria-hidden="true" />
        <span>Memuat produk…</span>
      </div>
    );
  }

  if (onRetry) {
    return (
      <Alert
        type="error"
        showIcon
        message="Gagal memuat produk."
        action={<Button onClick={onRetry}>Coba lagi</Button>}
      />
    );
  }

  if (products.length === 0) {
    return (
      <Empty
        className={styles.catalogEmpty}
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description="Tidak ada produk yang cocok."
      />
    );
  }

  return (
    <div className={styles.grid}>
      {products.map((product) => (
        <Button
          key={product.id}
          className={styles.card}
          data-sold-out={product.stock === 0}
          disabled={disabled || product.stock === 0}
          onClick={() => onSelect(product)}
        >
          <span className={styles.productIdentity}>
            <span className={styles.productName}>{product.name}</span>
            <span className={styles.productCode}>{product.code ?? 'Kode belum diisi'}</span>
          </span>
          {product.stock > 0 && (
            <span className={styles.addProductIcon} aria-hidden="true">
              <PlusOutlined />
            </span>
          )}
          <span className={styles.productDetails}>
            <strong className={styles.productPrice}>{formatRupiah(product.price)}</strong>
            <span className={styles.productStock} data-low-stock={product.stock > 0 && product.stock <= 3}>
              {product.stock === 0 ? 'Stok habis (0)' : `Stok ${product.stock}`}
            </span>
          </span>
        </Button>
      ))}
    </div>
  );
}
