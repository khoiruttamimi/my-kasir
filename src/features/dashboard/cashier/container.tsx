'use client';

import { useEffect, useRef, useState, useTransition, type KeyboardEvent } from 'react';
import { Alert, Button, Input, Pagination, Typography, type InputRef } from 'antd';
import idID from 'antd/locale/id_ID';
import {
  BarcodeOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  SearchOutlined,
  ShopOutlined,
  ShoppingCartOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import { useDashboardFocusMode } from '@/components/dashboard-layout/focus-mode';
import { useQueryParams } from '@/hooks/use-query-params';
import { formatRupiah } from '@/utils/format-money';
import CartPanel from './components/cart-panel';
import CashPaymentModal from './components/cash-payment-modal';
import CheckoutSuccessModal from './components/checkout-success-modal';
import ProductGrid from './components/product-grid';
import { useCartViewport } from './hooks/use-cart-viewport';
import { useCashCheckout } from './hooks/use-cash-checkout';
import { useCashierCart } from './hooks/use-cashier-cart';
import {
  ScanLookupTimeout,
  useCashierCodeLookup,
  useCashierProducts,
  type CashierProduct,
} from './hooks/use-cashier-products';
import styles from './styles.module.scss';

const PAGE_SIZE = 10;
const SEARCH_DELAY_MS = 200;

const scanMessages = {
  pending: 'Sedang mencari kode. Pindai ulang kode yang dipindai saat pencarian berlangsung.',
  missing: 'Kode produk tidak ditemukan',
  outOfStock: 'Stok produk habis.',
  stockLimit: 'Jumlah produk di keranjang sudah mencapai batas stok.',
  timeout: 'Pencarian kode melebihi batas waktu. Coba lagi.',
  network: 'Gagal mencari kode produk. Periksa koneksi dan coba lagi.',
  failure: 'Gagal mencari kode produk. Coba lagi.',
};

export default function CashierContainer() {
  const [search, setSearch] = useState('');
  const [debouncedTerm, setDebouncedTerm] = useState('');
  const [lastAdded, setLastAdded] = useState('');
  const [additions, setAdditions] = useState(0);
  const [scanStatus, setScanStatus] = useState<keyof typeof scanMessages | null>(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const scanRequest = useRef<AbortController | null>(null);
  const searchInput = useRef<InputRef>(null);
  const catalogPanel = useRef<HTMLElement>(null);
  const [pagePending, startPageTransition] = useTransition();
  const cartHeading = useRef<HTMLElement>(null);
  const { cashierRef, toolbarRef } = useCartViewport();
  const focusMode = useDashboardFocusMode();
  const { getParam, setParams } = useQueryParams();
  const { addProduct, updatePrices, updateStocks, ...cart } = useCashierCart();
  const checkout = useCashCheckout({
    ...cart,
    updatePrices,
    updateStocks,
    clear: () => {
      setPaymentOpen(false);
      cart.clear();
      setLastAdded('');
      setScanStatus(null);
    },
  });
  const lookupCode = useCashierCodeLookup();
  const term = search.trim();
  const requestedPage = Number(getParam('page'));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedTerm(term), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [term]);

  useEffect(
    () => () => {
      const request = scanRequest.current;
      scanRequest.current = null;
      request?.abort();
    },
    [],
  );

  const changingQuery = term !== debouncedTerm || pagePending;
  const { data, isPending, isError, isFetching, refetch } = useCashierProducts(
    { page, limit: PAGE_SIZE, search: debouncedTerm },
    !changingQuery,
  );
  const loading = changingQuery || isPending || (isError && isFetching);
  const pagination = !loading && !isError ? data?.pagination : undefined;

  function changePage(nextPage: number) {
    startPageTransition(() => setParams({ page: nextPage === 1 ? null : nextPage }));
  }

  function changeSearch(value: string) {
    if (scanRequest.current || checkout.isLocked()) return;
    setSearch(value);
    setScanStatus(null);
    if (value.trim() !== term && (getParam('page') !== null || pagePending)) {
      changePage(1);
    }
  }

  function selectProduct(product: CashierProduct, source: 'catalog' | 'scan' = 'catalog') {
    if (checkout.isLocked()) return false;
    const added = addProduct(product, source);
    if (source === 'scan' || !scanRequest.current) {
      setScanStatus(added ? null : product.stock === 0 ? 'outOfStock' : 'stockLimit');
    }
    if (added) {
      setLastAdded(product.name);
      setAdditions((count) => count + 1);
    }
    return added;
  }

  async function submitScan(value: string) {
    const code = value.trim();
    if (!code || scanRequest.current || checkout.isLocked()) return;

    const controller = new AbortController();
    scanRequest.current = controller;
    setLastAdded('');
    setScanStatus('pending');
    try {
      const product = await lookupCode(code, controller);
      if (scanRequest.current !== controller || controller.signal.aborted) return;
      if (!product) {
        setScanStatus('missing');
        return;
      }
      if (!selectProduct(product, 'scan')) return;
      setSearch('');
      if (getParam('page') !== null || pagePending) changePage(1);
    } catch (error) {
      if (scanRequest.current !== controller) return;
      if (error instanceof ScanLookupTimeout) setScanStatus('timeout');
      else if (error instanceof TypeError) setScanStatus('network');
      else setScanStatus('failure');
    } finally {
      if (scanRequest.current === controller) scanRequest.current = null;
    }
  }

  function handleScanKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' || event.repeat || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void submitScan(event.currentTarget.value);
  }

  function focusSearch() {
    searchInput.current?.focus({ preventScroll: true });
    const catalog = catalogPanel.current;
    if (catalog) {
      catalog.scrollTop = 0;
      catalog.scrollIntoView?.({ block: 'start' });
    }
  }

  function clearStockLimitWarning() {
    setScanStatus((status) => (status === 'stockLimit' ? null : status));
  }

  const canRetry = scanStatus === 'timeout' || scanStatus === 'network' || scanStatus === 'failure';
  const showStockWarning = scanStatus === 'outOfStock' || scanStatus === 'stockLimit';
  const scanPending = scanStatus === 'pending';
  const focusLabel = focusMode?.active ? 'Keluar layar penuh' : 'Layar penuh';

  return (
    <section ref={cashierRef} className={styles.cashier} lang="id" aria-labelledby="cashier-title">
      <div ref={toolbarRef} className={styles.heading}>
        <div className={styles.pageIdentity}>
          <span className={styles.pageIcon}>
            <ShopOutlined aria-hidden="true" />
          </span>
          <Typography.Title level={2} id="cashier-title">
            Kasir
          </Typography.Title>
          <span className={styles.itemCount}>{cart.totalItems} item</span>
        </div>
        <div className={styles.toolbar}>
          <Button
            className={styles.cartShortcut}
            icon={<ShoppingCartOutlined aria-hidden="true" />}
            onClick={() => {
              cartHeading.current?.focus({ preventScroll: true });
              cartHeading.current?.scrollIntoView?.({ block: 'start' });
            }}
          >
            <span>Lihat keranjang</span>
            <strong>{formatRupiah(cart.grandTotal)}</strong>
          </Button>
          <Button
            className={styles.scanShortcut}
            icon={<BarcodeOutlined aria-hidden="true" />}
            aria-label="Ke pencarian produk"
            title="Ke pencarian produk"
            onClick={focusSearch}
          />
          {focusMode && (
            <Button
              className={styles.focusToggle}
              aria-label={focusLabel}
              title={focusLabel}
              aria-pressed={focusMode.active}
              icon={
                focusMode.active ? (
                  <FullscreenExitOutlined aria-hidden="true" />
                ) : (
                  <FullscreenOutlined aria-hidden="true" />
                )
              }
              onClick={focusMode.toggle}
            >
              <span className={styles.focusToggleLabel}>{focusLabel}</span>
            </Button>
          )}
        </div>
      </div>
      <div className={styles.workspace}>
        <section
          ref={catalogPanel}
          className={`${styles.panel} ${styles.catalog}`}
          aria-labelledby="cashier-catalog-title"
        >
          <div className={styles.catalogHeader}>
            <Typography.Title level={3} id="cashier-catalog-title" className={styles.sectionTitle}>
              Katalog produk
            </Typography.Title>
            {pagination && <span className={styles.catalogCount}>{pagination.total} produk</span>}
          </div>
          <div className={styles.search}>
            <label htmlFor="cashier-search">Cari nama atau kode produk</label>
            <Input
              ref={searchInput}
              id="cashier-search"
              size="large"
              prefix={<SearchOutlined aria-hidden="true" />}
              aria-describedby="cashier-search-hint"
              value={search}
              readOnly={scanStatus === 'pending' || checkout.locked}
              onChange={(event) => changeSearch(event.target.value)}
              onKeyDown={handleScanKey}
              allowClear
            />
            <span className={styles.searchHint} id="cashier-search-hint">
              <BarcodeOutlined aria-hidden="true" />
              Pindai barcode atau ketik kode lalu tekan Enter.
            </span>
          </div>
          <div role={showStockWarning ? undefined : 'status'} className={styles.feedback}>
            {showStockWarning ? (
              <Alert showIcon type="warning" message={scanMessages[scanStatus]} />
            ) : scanStatus ? (
              scanMessages[scanStatus]
            ) : (
              lastAdded && `${lastAdded} ditambahkan.`
            )}
            {canRetry && (
              <Button type="link" disabled={checkout.locked} onClick={() => void submitScan(search)}>
                Coba lagi
              </Button>
            )}
          </div>
          <ProductGrid
            products={data?.products}
            loading={loading}
            disabled={checkout.locked}
            onRetry={isError ? () => void refetch() : undefined}
            onSelect={selectProduct}
          />
          {pagination && page > Math.max(1, pagination.totalPages) ? (
            <Button className={styles.pagination} onClick={() => changePage(1)}>
              Kembali ke halaman pertama
            </Button>
          ) : pagination && pagination.totalPages > 1 ? (
            <nav className={styles.pagination} aria-label="Halaman katalog produk">
              <Pagination
                current={page}
                pageSize={PAGE_SIZE}
                total={pagination.total}
                showSizeChanger={false}
                showLessItems
                locale={idID.Pagination}
                onChange={changePage}
              />
            </nav>
          ) : null}
        </section>
        <CartPanel
          {...cart}
          headingRef={cartHeading}
          additions={additions}
          disabled={checkout.locked}
          increaseQuantity={(id) => {
            if (!checkout.isLocked()) cart.increaseQuantity(id);
          }}
          decreaseQuantity={(id) => {
            if (checkout.isLocked()) return;
            cart.decreaseQuantity(id);
            clearStockLimitWarning();
          }}
          setQuantity={(id, quantity) => {
            if (checkout.isLocked()) return;
            cart.setQuantity(id, quantity);
            clearStockLimitWarning();
          }}
          removeProduct={(id) => {
            if (checkout.isLocked()) return;
            cart.removeProduct(id);
            clearStockLimitWarning();
          }}
          clear={() => {
            if (checkout.isLocked()) return;
            cart.clear();
            clearStockLimitWarning();
          }}
        >
          {checkout.failure?.retry && !paymentOpen && (
            <Alert type="warning" showIcon message="Status pembayaran sebelumnya akan diperiksa saat kamu coba lagi." />
          )}
          <Button
            type="primary"
            className={`${styles.payButton} ${styles.openPayment}`}
            size="large"
            icon={<WalletOutlined aria-hidden="true" />}
            block
            aria-haspopup="dialog"
            disabled={cart.lines.length === 0 || scanPending || checkout.isPending}
            onClick={() => {
              if (!scanRequest.current) setPaymentOpen(true);
            }}
          >
            {checkout.failure?.retry ? 'Lanjutkan pembayaran' : 'Bayar'}
          </Button>
        </CartPanel>
      </div>
      {!checkout.receipt && (
        <CashPaymentModal
          open={paymentOpen}
          checkout={checkout}
          total={cart.grandTotal}
          scanPending={scanPending}
          onClose={() => {
            if (!checkout.isSubmitting()) setPaymentOpen(false);
          }}
          onPay={() => {
            if (!scanRequest.current) void checkout.submit();
          }}
        />
      )}
      {checkout.receipt && (
        <CheckoutSuccessModal
          receipt={checkout.receipt}
          onNewSale={() => {
            checkout.closeReceipt();
            requestAnimationFrame(focusSearch);
          }}
        />
      )}
    </section>
  );
}
