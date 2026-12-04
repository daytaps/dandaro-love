jest.mock('expo-router', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    Redirect: ({ href }: { href: string }) => React.createElement(Text, null, `redirect:${href}`),
    router: { push: jest.fn() },
  };
});

jest.mock('../src/features/profile/profileApi', () => ({ getMyProfile: jest.fn() }));
jest.mock('../src/features/profile/photoApi', () => ({ getSignedPhotoUrl: jest.fn() }));

import { act } from 'react';
import { render, screen } from '@testing-library/react-native';
import { getMyProfile } from '../src/features/profile/profileApi';
import ProfileScreen from '../app/(app)/profile';

const getMyProfileMock = getMyProfile as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
});

test('redirects to onboarding when the user has no profile', async () => {
  getMyProfileMock.mockResolvedValue(null);

  await act(async () => {
    render(<ProfileScreen />);
  });

  expect(await screen.findByText('redirect:/onboarding')).toBeTruthy();
});

test('shows the display name when a profile exists', async () => {
  getMyProfileMock.mockResolvedValue({
    id: 'user-1',
    display_name: 'Nhàkarédzo',
    birth_date: '2000-01-01',
    gender: null,
    interested_in: null,
    intention: null,
    city_id: null,
    city_name: null,
    bio: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    photos: [],
  });

  await act(async () => {
    render(<ProfileScreen />);
  });

  expect(await screen.findByText('Nhàkarédzo')).toBeTruthy();
});

test('shows the city name when present', async () => {
  getMyProfileMock.mockResolvedValue({
    id: 'user-1',
    display_name: 'Nhàkarédzo',
    birth_date: '2000-01-01',
    gender: null,
    interested_in: null,
    intention: null,
    city_id: 'city-1',
    city_name: 'Harare',
    bio: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    photos: [],
  });

  await act(async () => {
    render(<ProfileScreen />);
  });

  expect(await screen.findByText('Harare')).toBeTruthy();
});
