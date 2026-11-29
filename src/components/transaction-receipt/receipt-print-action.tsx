'use client';

import { useEffect, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { PrinterOutlined } from '@ant-design/icons';
import { Button, type ButtonProps } from 'antd';
import type { Transaction } from '@/models/transaction';
import Receipt from './receipt';
import styles from './styles.module.scss';

type ReceiptPrintActionProps = {
  transaction?: Transaction;
  loading?: boolean;
  size?: ButtonProps['size'];
};

export default function ReceiptPrintAction({ transaction, loading, size }: ReceiptPrintActionProps) {
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    const finishPrinting = () => setPrinting(false);
    window.addEventListener('afterprint', finishPrinting);
    return () => window.removeEventListener('afterprint', finishPrinting);
  }, []);

  function printReceipt() {
    // Mount the print-only document before the browser snapshots the page.
    flushSync(() => setPrinting(true));
    window.print();
  }

  return (
    <>
      <Button
        icon={<PrinterOutlined aria-hidden="true" />}
        size={size}
        loading={loading}
        disabled={!transaction}
        onClick={printReceipt}
      >
        Cetak Struk
      </Button>
      {printing &&
        transaction &&
        createPortal(
          <div className={styles.printRoot}>
            <Receipt transaction={transaction} />
          </div>,
          document.body,
        )}
    </>
  );
}
