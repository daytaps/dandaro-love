jest.mock('expo-router', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    router: { push: jest.fn() },
    Redirect: ({ href }: { href: string }) => React.createElement(Text, null, `redirect:${href}`),
  };
});
jest.mock('../src/features/discovery/discoveryApi', () => ({ getMyMatches: jest.fn() }));
jest.mock('../src/features/profile/photoApi', () => ({ getSignedPhotoUrl: jest.fn() }));

import { fireEvent, render } from '@testing-library/react-native';
import { router } from 'expo-router';
import { getMyMatches } from '../src/features/discovery/discoveryApi';
import { getSignedPhotoUrl } from '../src/features/profile/photoApi';
import MatchesScreen from '../app/(app)/matches';

const getMyMatchesMock = getMyMatches as jest.Mock;
const getSignedPhotoUrlMock = getSignedPhotoUrl as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
});

test('lists matches and opens the match placeholder', async () => {
  getMyMatchesMock.mockResolvedValue([{
    matchId: 'm1', profileId: 'p2', displayName: 'Ada',
    photoPath: 'p2/1.jpg', createdAt: '2026-12-02T00:00:00Z',
  }]);
  getSignedPhotoUrlMock.mockResolvedValue('https://signed');

  const view = await render(<MatchesScreen />);
  await fireEvent.press(await view.findByText('Ada'));

  expect(router.push).toHaveBeenCalledWith('/match/m1');
});

test('shows an empty state with no matches', async () => {
  getMyMatchesMock.mockResolvedValue([]);
  const view = await render(<MatchesScreen />);
  expect(await view.findByText('No matches yet.')).toBeTruthy();
});
