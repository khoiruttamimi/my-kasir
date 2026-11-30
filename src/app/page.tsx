import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import LoginContainer from '@/features/auth/login/container';
import styles from './auth/styles.module.scss';

const title = 'My Kasir | Aplikasi Kasir (POS) untuk Toko';
const description =
  'Catat penjualan tunai dan QRIS, kelola produk dan stok, serta lihat riwayat transaksi dan cetak struk dengan My Kasir.';
const siteUrl = process.env.SITE_URL ? new URL('/', process.env.SITE_URL) : undefined;

export const metadata: Metadata = {
  title,
  description,
  alternates: siteUrl ? { canonical: siteUrl } : undefined,
  openGraph: {
    type: 'website',
    locale: 'id_ID',
    siteName: 'My Kasir',
    title,
    description,
    url: siteUrl,
  },
};

export default async function Home() {
  if (await auth()) {
    redirect('/dashboard/cashier');
  }

  return (
    <main className={styles.authWrapper}>
      <LoginContainer introduction={description} />
    </main>
  );
}
