import type { Metadata } from 'next';
import LoginContainer from '@/features/auth/login/container';

export const metadata: Metadata = {
  robots: { index: false, follow: true },
};

export default function Login() {
  return <LoginContainer />;
}
