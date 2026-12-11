jest.mock('expo-router', () => {
  const React = require('react');
  return {
    router: { push: jest.fn() },
    useFocusEffect: (callback: () => void | (() => void)) => {
      React.useEffect(callback, []);
    },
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

beforeEach(() => jest.clearAllMocks());

const match = {
  matchId: 'm1', conversationId: 'c1', profileId: 'p2', displayName: 'Ada',
  photoPath: 'p2/1.jpg', createdAt: '2026-12-02T00:00:00Z',
  lastMessageBody: 'Hey there', lastMessageAt: '2026-12-09T10:00:00Z', unreadCount: 2,
};

test('shows a preview, unread badge, and opens the chat', async () => {
  getMyMatchesMock.mockResolvedValue([match]);
  getSignedPhotoUrlMock.mockResolvedValue('https://signed');

  const view = await render(<MatchesScreen />);
  await fireEvent.press(await view.findByText('Ada'));

  expect(router.push).toHaveBeenCalledWith('/match/m1');
  expect(view.getByText('Hey there')).toBeTruthy();
  expect(view.getByText('2')).toBeTruthy();
});

test('uses say hello for a new match', async () => {
  getMyMatchesMock.mockResolvedValue([{ ...match, lastMessageBody: null, unreadCount: 0 }]);
  const view = await render(<MatchesScreen />);
  expect(await view.findByText('Say hello.')).toBeTruthy();
});

test('shows an empty state with no matches', async () => {
  getMyMatchesMock.mockResolvedValue([]);
  const view = await render(<MatchesScreen />);
  expect(await view.findByText('No matches yet.')).toBeTruthy();
});
