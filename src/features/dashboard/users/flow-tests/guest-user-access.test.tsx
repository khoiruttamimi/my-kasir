/** @jest-environment jsdom */
import '@testing-library/jest-dom/jest-globals';
import { afterAll, beforeAll, expect, test } from '@jest/globals';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App, ConfigProvider } from 'antd';
import UsersContainer from '../container';

jest.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/users',
  useRouter: () => ({ push: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { role: 'guest' } }, status: 'authenticated' }),
}));

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    value: () => ({ matches: false, addListener: jest.fn(), removeListener: jest.fn() }),
  });
  // jsdom cannot measure the scrollbar pseudo-element used by Ant Design's table.
  const getComputedStyle = window.getComputedStyle.bind(window);
  jest.spyOn(window, 'getComputedStyle').mockImplementation((element) => getComputedStyle(element));
});

afterAll(() => {
  jest.restoreAllMocks();
});

test.each([
  { action: 'Add user', title: 'Add New User', name: '' },
  { action: 'Edit Guest Account', title: 'Edit User', name: 'Guest Account' },
])('guests can open $title with confirmation disabled', ({ action, title, name }) => {
  const users = {
    data: [{ id: 'guest', name: 'Guest Account', email: 'guest@example.com', role: 'guest' }],
    pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
  };
  const client = new QueryClient({
    defaultOptions: { queries: { initialData: users, staleTime: Infinity, gcTime: 0 } },
  });

  render(
    <QueryClientProvider client={client}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <UsersContainer />
        </App>
      </ConfigProvider>
    </QueryClientProvider>,
  );

  expect(screen.getByText('Guest')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Delete Guest Account' })).toBeDisabled();
  const openForm = screen.getByRole('button', { name: action });
  expect(openForm).toBeEnabled();
  fireEvent.click(openForm);

  const dialog = within(screen.getByRole('dialog', { name: title }));
  expect(dialog.getByPlaceholderText('Enter name')).toHaveValue(name);
  expect(dialog.getByRole('button', { name: 'OK' })).toBeDisabled();
  expect(dialog.getByRole('button', { name: 'Cancel' })).toBeEnabled();
});
