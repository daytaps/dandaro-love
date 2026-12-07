jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('../src/features/auth/useSession', () => ({
  useSession: () => ({ session: null, loading: false }),
}));
jest.mock('../src/features/discovery/discoveryApi', () => ({
  getGuestCandidates: jest.fn(),
  getDiscoveryCandidates: jest.fn(),
  recordSwipe: jest.fn(),
}));
jest.mock('../src/features/profile/profileApi', () => ({ getMyProfile: jest.fn() }));
jest.mock('../src/features/profile/photoApi', () => ({ getSignedPhotoUrl: jest.fn() }));

import { fireEvent, render } from '@testing-library/react-native';
import { router } from 'expo-router';
import { getGuestCandidates, getDiscoveryCandidates } from '../src/features/discovery/discoveryApi';
import { getSignedPhotoUrl } from '../src/features/profile/photoApi';
import DiscoverScreen from '../app/(app)/index';

const getGuestCandidatesMock = getGuestCandidates as jest.Mock;
const getDiscoveryCandidatesMock = getDiscoveryCandidates as jest.Mock;
const getSignedPhotoUrlMock = getSignedPhotoUrl as jest.Mock;

beforeEach(() => jest.clearAllMocks());

test('renders minimal guest cards and no like or pass', async () => {
  getGuestCandidatesMock.mockResolvedValue([
    { firstName: 'Ada', age: 30, cityName: 'Harare' },
  ]);

  const view = await render(<DiscoverScreen />);

  expect(await view.findByText('Ada, 30')).toBeTruthy();
  expect(view.getByText('Harare')).toBeTruthy();
  expect(view.queryByText('Like')).toBeNull();
  expect(view.queryByText('Pass')).toBeNull();
  expect(getSignedPhotoUrlMock).not.toHaveBeenCalled();
  expect(getDiscoveryCandidatesMock).not.toHaveBeenCalled();
});

test('guest call to action opens sign-up', async () => {
  getGuestCandidatesMock.mockResolvedValue([
    { firstName: 'Ada', age: 30, cityName: 'Harare' },
  ]);

  const view = await render(<DiscoverScreen />);
  await fireEvent.press(await view.findByText('Sign up to like and match.'));

  expect(router.push).toHaveBeenCalledWith('/sign-up');
});

test('empty guest feed still offers sign-up', async () => {
  getGuestCandidatesMock.mockResolvedValue([]);

  const view = await render(<DiscoverScreen />);

  expect(await view.findByText('No profiles to show yet.')).toBeTruthy();
  expect(view.getByText('Sign up to like and match.')).toBeTruthy();
});

test('guest feed failure shows a retry', async () => {
  getGuestCandidatesMock
    .mockRejectedValueOnce(new Error('Network error'))
    .mockResolvedValueOnce([{ firstName: 'Ada', age: 30, cityName: 'Harare' }]);

  const view = await render(<DiscoverScreen />);

  expect(await view.findByText('Something went wrong.')).toBeTruthy();
  await fireEvent.press(view.getByText('Retry'));
  expect(await view.findByText('Ada, 30')).toBeTruthy();
});
