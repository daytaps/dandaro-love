jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
}));

jest.mock('../src/features/discovery/discoveryApi', () => ({
  getGuestCandidates: jest.fn(),
  getDiscoveryCandidates: jest.fn(),
  recordSwipe: jest.fn(),
}));

jest.mock('../src/features/auth/useSession', () => ({
  useSession: () => ({ session: { user: { id: 'user-1' } }, loading: false }),
}));

jest.mock('../src/features/profile/profileApi', () => ({ getMyProfile: jest.fn() }));
jest.mock('../src/features/profile/photoApi', () => ({ getSignedPhotoUrl: jest.fn() }));

import { act } from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import {
  getDiscoveryCandidates,
  recordSwipe,
  type CandidateCard,
} from '../src/features/discovery/discoveryApi';
import { getMyProfile } from '../src/features/profile/profileApi';
import { getSignedPhotoUrl } from '../src/features/profile/photoApi';
import DiscoverScreen from '../app/(app)/index';

const getMyProfileMock = getMyProfile as jest.Mock;
const getDiscoveryCandidatesMock = getDiscoveryCandidates as jest.Mock;
const recordSwipeMock = recordSwipe as jest.Mock;
const getSignedPhotoUrlMock = getSignedPhotoUrl as jest.Mock;

const candidate: CandidateCard = {
  profileId: 'p2',
  displayName: 'Ada',
  age: 30,
  cityName: 'Harare',
  photoPath: 'p2/1.jpg',
  bio: 'Hi',
  intention: 'long_term',
  gender: 'man',
};

const secondCandidate: CandidateCard = {
  profileId: 'p3',
  displayName: 'Bea',
  age: 28,
  cityName: 'Harare',
  photoPath: 'p3/1.jpg',
  bio: null,
  intention: 'friends',
  gender: 'man',
};

const completeProfile = { city_id: 'c1', gender: 'woman', interested_in: 'men', photos: [] };

beforeEach(() => {
  jest.clearAllMocks();
  getMyProfileMock.mockResolvedValue(completeProfile);
  getDiscoveryCandidatesMock.mockResolvedValue([candidate]);
  recordSwipeMock.mockResolvedValue({ matched: false, matchId: null, stale: false });
  getSignedPhotoUrlMock.mockResolvedValue('https://signed');
});

test('shows a candidate and records a like', async () => {
  getMyProfileMock.mockResolvedValue({ city_id: 'c1', gender: 'woman', interested_in: 'men', photos: [] });
  getDiscoveryCandidatesMock.mockResolvedValue([candidate]);
  recordSwipeMock.mockResolvedValue({ matched: false, matchId: null, stale: false });

  const view = await render(<DiscoverScreen />);
  expect(await view.findByText('Ada, 30')).toBeTruthy();

  await fireEvent.press(view.getByText('Like'));
  expect(recordSwipe).toHaveBeenCalledWith('p2', 'like');
});

test('shows the match modal on a mutual like', async () => {
  recordSwipeMock.mockResolvedValue({ matched: true, matchId: 'm1', stale: false });
  const view = await render(<DiscoverScreen />);
  await fireEvent.press(await view.findByText('Like'));

  expect(await view.findByText("It's a match")).toBeTruthy();
  await fireEvent.press(view.getByText('Send message'));
  expect(router.push).toHaveBeenCalledWith('/match/m1');
});

test('a stale swipe drops the card and shows the next candidate', async () => {
  getDiscoveryCandidatesMock.mockResolvedValue([candidate, secondCandidate]);
  recordSwipeMock.mockResolvedValueOnce({ matched: false, matchId: null, stale: true });

  const view = await render(<DiscoverScreen />);
  await fireEvent.press(await view.findByText('Like'));

  expect(await view.findByText('Bea, 28')).toBeTruthy();
});

test('reloads once when the initial deck is empty', async () => {
  getDiscoveryCandidatesMock
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([candidate]);

  const view = await render(<DiscoverScreen />);

  expect(await view.findByText('Ada, 30')).toBeTruthy();
  expect(getDiscoveryCandidatesMock).toHaveBeenCalledTimes(2);
});

test('reloads once when a swipe drains the last card', async () => {
  getDiscoveryCandidatesMock
    .mockResolvedValueOnce([candidate])
    .mockResolvedValueOnce([secondCandidate]);

  const view = await render(<DiscoverScreen />);
  await fireEvent.press(await view.findByText('Like'));

  expect(await view.findByText('Bea, 28')).toBeTruthy();
  expect(getDiscoveryCandidatesMock).toHaveBeenCalledTimes(2);
});

test('stops after one reload when the deck stays empty', async () => {
  getDiscoveryCandidatesMock.mockResolvedValue([]);

  const view = await render(<DiscoverScreen />);

  await waitFor(() => expect(getDiscoveryCandidatesMock).toHaveBeenCalledTimes(2));
  expect(await view.findByText('No more profiles nearby.')).toBeTruthy();
  expect(getDiscoveryCandidatesMock).toHaveBeenCalledTimes(2);
});

test('ignores a double-tap while a swipe is in flight', async () => {
  getDiscoveryCandidatesMock.mockResolvedValue([candidate, secondCandidate]);
  let resolveSwipe!: (value: { matched: boolean; matchId: string | null; stale: boolean }) => void;
  recordSwipeMock.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveSwipe = resolve;
      })
  );

  const view = await render(<DiscoverScreen />);
  await view.findByText('Ada, 30');

  let fiber = view.getByText('Like').unstable_fiber;
  let onPress: (() => void) | undefined;
  while (fiber && !onPress) {
    const candidateHandler = (fiber.memoizedProps as { onPress?: unknown } | null)?.onPress;
    if (typeof candidateHandler === 'function') {
      onPress = candidateHandler as () => void;
    }
    fiber = fiber.return;
  }

  await act(async () => {
    onPress?.();
    onPress?.();

    expect(recordSwipeMock).toHaveBeenCalledTimes(1);
    expect(recordSwipeMock).toHaveBeenCalledWith('p2', 'like');

    resolveSwipe({ matched: false, matchId: null, stale: false });
  });

  expect(await view.findByText('Bea, 28')).toBeTruthy();
});

test('a transient swipe error keeps the card and can retry', async () => {
  getDiscoveryCandidatesMock.mockResolvedValue([candidate, secondCandidate]);
  recordSwipeMock
    .mockRejectedValueOnce(new Error('Network error'))
    .mockResolvedValueOnce({ matched: false, matchId: null, stale: false });

  const view = await render(<DiscoverScreen />);
  await view.findByText('Ada, 30');

  await fireEvent.press(view.getByText('Like'));

  expect(await view.findByText('Network error')).toBeTruthy();
  expect(view.getByText('Ada, 30')).toBeTruthy();

  await fireEvent.press(view.getByText('Like'));

  expect(await view.findByText('Bea, 28')).toBeTruthy();
  expect(recordSwipeMock).toHaveBeenCalledTimes(2);
});

test('prompts an incomplete profile to finish setup', async () => {
  getMyProfileMock.mockResolvedValue({ city_id: null, gender: null, interested_in: null, photos: [] });
  const view = await render(<DiscoverScreen />);

  expect(await view.findByText('Finish your profile to start discovering.')).toBeTruthy();
});
