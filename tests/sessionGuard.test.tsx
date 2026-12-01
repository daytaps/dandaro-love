jest.mock('expo-router', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    Stack: () => null,
    Redirect: ({ href }: { href: string }) => React.createElement(Text, null, `redirect:${href}`),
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

import { act } from 'react';
import { render, screen } from '@testing-library/react-native';
import { SessionProvider } from '../src/features/auth/SessionProvider';
import AppLayout from '../app/(app)/_layout';

test('unauthenticated users are redirected to sign-up', async () => {
  await act(async () => {
    render(
      <SessionProvider>
        <AppLayout />
      </SessionProvider>
    );
  });

  expect(screen.getByText('redirect:/sign-up')).toBeTruthy();
});
