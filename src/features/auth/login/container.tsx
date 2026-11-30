'use client';

import { FormItem, Title } from '@/components/antd-wrapper';
import { Alert, Button, Card, Form, Input } from 'antd';
import Image from 'next/image';
import { signIn } from 'next-auth/react';
import { useState } from 'react';
import { LoginFormValues } from './types';
import { useRouter } from 'next/navigation';

const LoginContainer = ({ introduction }: { introduction?: string }) => {
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState('');
  const router = useRouter();

  const handleSubmit = async (values: LoginFormValues) => {
    setLoading(true);
    setErrorText('');
    const result = await signIn('credentials', {
      email: values.email,
      password: values.password,
      redirect: false,
    });

    setLoading(false);

    if (result?.error && result.error === 'CredentialsSignin') {
      setErrorText('Invalid email or password');
      return;
    } else if (result?.error) {
      setErrorText('System error');
      return;
    }
    setErrorText('');
    router.replace('/dashboard/cashier');
  };

  return (
    <Card style={{ width: 420 }}>
      <div style={{ textAlign: 'center' }}>
        <Image
          src="/logo/logo_text.png"
          alt="My Kasir"
          width={1024}
          height={1024}
          sizes="190px"
          loading="eager"
          style={{ marginBottom: 16, height: 50, width: 190, objectFit: 'cover' }}
        />
        {introduction && (
          <div lang="id">
            <Title level={1}>Aplikasi Kasir untuk Toko</Title>
            <p className="mb-16">{introduction}</p>
          </div>
        )}
      </div>
      <Form layout="vertical" onFinish={handleSubmit}>
        <FormItem
          label="Email"
          name="email"
          rules={[
            { required: true, message: 'Email is required' },
            { type: 'email', message: 'Invalid email' },
          ]}
        >
          <Input placeholder="Enter your email" />
        </FormItem>

        <FormItem label="Password" name="password" rules={[{ required: true, message: 'Password is required' }]}>
          <Input.Password placeholder="Enter your password" />
        </FormItem>

        {errorText && <Alert message={errorText} type="error" showIcon />}

        <Button type="primary" htmlType="submit" block loading={loading} className="mt-16">
          Login
        </Button>
      </Form>
    </Card>
  );
};

export default LoginContainer;
