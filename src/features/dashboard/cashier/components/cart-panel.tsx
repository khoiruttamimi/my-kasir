import { DeleteOutlined, MinusOutlined, PlusOutlined, ShoppingCartOutlined, WarningOutlined } from '@ant-design/icons';
import { App, Button, Empty, Input, Typography } from 'antd';
import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { formatRupiah } from '@/utils/format-money';
import type { useCashierCart } from '../hooks/use-cashier-cart';
import styles from '../styles.module.scss';

type CartPanelProps = Omit<ReturnType<typeof useCashierCart>, 'addProduct' | 'updatePrices' | 'updateStocks'> & {
  headingRef?: Ref<HTMLElement>;
  additions?: number;
  disabled?: boolean;
  children?: ReactNode;
};

function CartQuantityInput({
  name,
  quantity,
  warningId,
  disabled,
  onCommit,
}: {
  name: string;
  quantity: number;
  warningId?: string;
  disabled?: boolean;
  onCommit: (quantity: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  function commit() {
    if (draft === null) return;
    const value = draft.trim();
    if (/^\d+$/.test(value)) onCommit(Number(value));
    setDraft(null);
  }

  return (
    <Input
      className={styles.quantityInput}
      inputMode="numeric"
      autoComplete="off"
      aria-label={`Jumlah ${name}`}
      aria-describedby={warningId}
      disabled={disabled}
      value={draft ?? String(quantity)}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onPressEnter={(event) => {
        event.preventDefault();
        commit();
      }}
    />
  );
}

function CartItemList({ additions, children }: { additions?: number; children: ReactNode }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    const scroll = scrollRef.current;
    const list = listRef.current;
    if (!frame || !scroll || !list) return;

    const updateShadows = () => {
      const scrollRange = scroll.scrollHeight - scroll.clientHeight;
      // Ignore subpixel gaps at either end of the list.
      const hasOverflow = scrollRange > 1;
      const hasItemsAbove = hasOverflow && scroll.scrollTop > 1;
      const hasItemsBelow = hasOverflow && scrollRange - scroll.scrollTop > 1;
      frame.toggleAttribute('data-scroll-above', hasItemsAbove);
      frame.toggleAttribute('data-scroll-below', hasItemsBelow);
      scroll.tabIndex = hasOverflow ? 0 : -1;
    };

    if (additions) scroll.scrollTop = scroll.scrollHeight;
    updateShadows();
    scroll.addEventListener('scroll', updateShadows, { passive: true });
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateShadows) : null;
    observer?.observe(scroll);
    observer?.observe(list);
    return () => {
      scroll.removeEventListener('scroll', updateShadows);
      observer?.disconnect();
    };
  }, [additions]);

  return (
    <div ref={frameRef} className={styles.cartListFrame}>
      <div ref={scrollRef} className={styles.cartListScroll} role="region" aria-label="Daftar produk di keranjang">
        <ul ref={listRef} className={styles.cartLines}>
          {children}
        </ul>
      </div>
    </div>
  );
}

export default function CartPanel({
  lines,
  totalItems,
  grandTotal,
  increaseQuantity,
  decreaseQuantity,
  setQuantity,
  removeProduct,
  clear,
  headingRef,
  additions,
  disabled,
  children,
}: CartPanelProps) {
  const { modal } = App.useApp();
  const isEmpty = lines.length === 0;

  function confirmClear() {
    modal.confirm({
      title: 'Kosongkan keranjang?',
      content: 'Semua produk akan dihapus dari keranjang.',
      okText: 'Kosongkan',
      cancelText: 'Batal',
      okButtonProps: { danger: true },
      autoFocusButton: 'cancel',
      onOk: clear,
    });
  }

  return (
    <section className={`${styles.panel} ${styles.cart}`} aria-labelledby="cashier-cart-title">
      <div className={styles.cartHeader}>
        <Typography.Title
          ref={headingRef}
          id="cashier-cart-title"
          level={3}
          tabIndex={-1}
          className={`${styles.sectionTitle} ${styles.cartTitle}`}
        >
          <ShoppingCartOutlined aria-hidden="true" />
          Keranjang
        </Typography.Title>
        <Button className={styles.clearCart} type="text" danger disabled={isEmpty || disabled} onClick={confirmClear}>
          Kosongkan keranjang
        </Button>
      </div>
      {isEmpty ? (
        <Empty
          className={styles.cartEmpty}
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="Keranjang masih kosong."
        />
      ) : (
        <CartItemList additions={additions}>
          {lines.map(({ productId, name, quantity, unitPrice, subtotal, stock }) => {
            const stockLimitReached = quantity >= stock;
            const warningId = `cashier-stock-limit-${productId}`;
            return (
              <li key={productId} className={styles.cartLine}>
                <div className={styles.cartLineIdentity}>
                  <strong className={styles.cartProductName}>{name}</strong>
                  <span className={styles.unitPrice}>
                    <span className={styles.visuallyHidden}>Harga satuan </span>
                    <span aria-hidden="true">@ </span>
                    {formatRupiah(unitPrice)}
                  </span>
                </div>
                <div className={styles.cartLineControls}>
                  <strong className={styles.lineTotal}>
                    <span className={styles.visuallyHidden}>Subtotal </span>
                    {formatRupiah(subtotal)}
                  </strong>
                  <div className={styles.cartActions}>
                    <div className={styles.quantityControl}>
                      <Button
                        icon={<MinusOutlined />}
                        aria-label={`Kurangi jumlah ${name}`}
                        disabled={disabled || quantity === 1}
                        onClick={() => decreaseQuantity(productId)}
                      />
                      <CartQuantityInput
                        name={name}
                        quantity={quantity}
                        warningId={stockLimitReached ? warningId : undefined}
                        disabled={disabled}
                        onCommit={(value) => setQuantity(productId, value)}
                      />
                      <Button
                        icon={<PlusOutlined />}
                        aria-label={`Tambah jumlah ${name}`}
                        aria-describedby={stockLimitReached ? warningId : undefined}
                        disabled={disabled || stockLimitReached}
                        onClick={() => increaseQuantity(productId)}
                      />
                    </div>
                    <Button
                      icon={<DeleteOutlined />}
                      aria-label={`Hapus ${name}`}
                      type="text"
                      danger
                      disabled={disabled}
                      onClick={() => removeProduct(productId)}
                    />
                  </div>
                </div>
                {stockLimitReached && (
                  <span id={warningId} className={styles.lineWarning} role="status">
                    <WarningOutlined aria-hidden="true" />
                    {quantity > stock
                      ? `Stok tersedia ${stock}. Kurangi jumlah atau hapus produk.`
                      : `Batas stok tercapai (${stock} tersedia).`}
                  </span>
                )}
              </li>
            );
          })}
        </CartItemList>
      )}
      <dl className={styles.cartSummary} aria-live="polite">
        <div>
          <dt>Jumlah item</dt>
          <dd>{totalItems}</dd>
        </div>
        <div className={styles.total}>
          <dt>Total</dt>
          <dd>
            <strong>{formatRupiah(grandTotal)}</strong>
          </dd>
        </div>
      </dl>
      {children}
    </section>
  );
}
