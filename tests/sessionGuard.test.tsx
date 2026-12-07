jest.mock('expo-router', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    Stack: () => null,
    Tabs: () => null,
    Redirect: ({ href }: { href: string }) => React.createElement(Text, null, `redirect:${href}`),
    usePathname: jest.fn(() => '/'),
  };
});

jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: jest.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: jest.fn(() => ({
        data: { subscription: { unsubscribe: jest.fn() } },
      })),
    },
  },
}));

jest.mock('../src/lib/signedUrlCache', () => ({
  signedUrlCache: { get: jest.fn(), set: jest.fn(), clear: jest.fn() },
}));

import { act } from 'react';
import { render, screen } from '@testing-library/react-native';
import { usePathname } from 'expo-router';
import { SessionProvider } from '../src/features/auth/SessionProvider';
import { supabase } from '../src/lib/supabase';
import { signedUrlCache } from '../src/lib/signedUrlCache';
import AppLayout from '../app/(app)/_layout';

const usePathnameMock = usePathname as jest.Mock;

async function renderLayout() {
  await act(async () => {
    render(
      <SessionProvider>
        <AppLayout />
      </SessionProvider>
    );
  });
}

test('a guest can stay on Discover', async () => {
  usePathnameMock.mockReturnValue('/');
  await renderLayout();
  expect(screen.queryByText('redirect:/sign-up')).toBeNull();
});

test('a guest on an account route is redirected to sign-up', async () => {
  usePathnameMock.mockReturnValue('/matches');
  await renderLayout();
  expect(screen.getByText('redirect:/sign-up')).toBeTruthy();
});

test('a signed-in user on an account route is not redirected', async () => {
  (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
    data: { session: { user: { id: 'user-1' } } },
  });
  usePathnameMock.mockReturnValue('/matches');
  await renderLayout();
  expect(screen.queryByText('redirect:/sign-up')).toBeNull();
});

test('clears the signed URL cache when the auth state changes', async () => {
  usePathnameMock.mockReturnValue('/');
  await renderLayout();

  const calls = (supabase.auth.onAuthStateChange as jest.Mock).mock.calls;
  const callback = calls[calls.length - 1][0];

  await act(async () => {
    callback('SIGNED_IN', { user: { id: 'user-1' } });
  });

  expect(signedUrlCache.clear).toHaveBeenCalled();
});

test('a failed session lookup resolves to unauthenticated instead of an endless spinner', async () => {
  (supabase.auth.getSession as jest.Mock).mockRejectedValueOnce(new Error('network down'));
  usePathnameMock.mockReturnValue('/matches');
  await renderLayout();
  expect(screen.getByText('redirect:/sign-up')).toBeTruthy();
});
