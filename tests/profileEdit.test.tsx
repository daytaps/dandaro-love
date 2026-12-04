jest.mock('expo-router', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    Redirect: ({ href }: { href: string }) => React.createElement(Text, null, `redirect:${href}`),
    router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
  };
});

jest.mock('../src/features/profile/profileApi', () => ({
  getMyProfile: jest.fn(),
  updateProfile: jest.fn(),
}));

jest.mock('../src/features/profile/photoApi', () => ({
  uploadPhoto: jest.fn(),
  deletePhoto: jest.fn(),
  setMainPhoto: jest.fn(),
  getSignedPhotoUrl: jest.fn(),
}));

jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

jest.mock('../src/features/discovery/citiesApi', () => ({
  listCities: jest.fn(),
}));

import { fireEvent, render, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import { getMyProfile, updateProfile } from '../src/features/profile/profileApi';
import { listCities } from '../src/features/discovery/citiesApi';
import { uploadPhoto } from '../src/features/profile/photoApi';
import ProfileEditScreen from '../app/(app)/profile/edit';

const getMyProfileMock = getMyProfile as jest.Mock;
const updateProfileMock = updateProfile as jest.Mock;
const uploadPhotoMock = uploadPhoto as jest.Mock;
const listCitiesMock = listCities as jest.Mock;
const requestPermission = ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock;
const launchLibrary = ImagePicker.launchImageLibraryAsync as jest.Mock;

const profile = {
  id: 'user-1',
  display_name: 'Ada',
  birth_date: '2000-01-01',
  gender: null,
  interested_in: null,
  intention: null,
  city_id: '11111111-1111-4111-8111-111111111111',
  city_name: 'Harare',
  bio: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  photos: [],
};

const cities = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Harare',
    countryCode: 'ZW',
    latitude: -17.8252,
    longitude: 31.0335,
  },
  { id: 'city-2', name: 'Lusaka', countryCode: 'ZM', latitude: -15.3875, longitude: 28.3228 },
];

beforeEach(() => {
  jest.clearAllMocks();
  getMyProfileMock.mockResolvedValue(profile);
  updateProfileMock.mockResolvedValue(profile);
  listCitiesMock.mockResolvedValue(cities);
  uploadPhotoMock.mockResolvedValue({});
  requestPermission.mockResolvedValue({ granted: true });
  launchLibrary.mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file://new.jpg' }],
  });
});

async function renderScreen() {
  const view = await render(<ProfileEditScreen />);
  await view.findByPlaceholderText('Display name');
  return view;
}

test('saving sends trimmed profile values', async () => {
  const view = await renderScreen();

  await fireEvent.changeText(view.getByPlaceholderText('Display name'), '  Ada  ');
  await fireEvent.changeText(view.getByPlaceholderText('Bio'), '  Hello  ');

  await fireEvent.press(view.getByText('Save'));

  await waitFor(() =>
    expect(updateProfileMock).toHaveBeenCalledWith({
      displayName: 'Ada',
      gender: null,
      interestedIn: null,
      intention: null,
      cityId: '11111111-1111-4111-8111-111111111111',
      bio: 'Hello',
    })
  );
});

test('choosing a city saves its id', async () => {
  getMyProfileMock.mockResolvedValue({ ...profile, city_id: null, city_name: null });
  const view = await renderScreen();

  await fireEvent.press(view.getByText('Choose a city'));
  await waitFor(() => expect(listCitiesMock).toHaveBeenCalled());

  await fireEvent.press(await view.findByText('Harare'));
  await fireEvent.press(view.getByText('Save'));

  await waitFor(() =>
    expect(updateProfileMock).toHaveBeenCalledWith(
      expect.objectContaining({ cityId: '11111111-1111-4111-8111-111111111111' })
    )
  );
});

test('adding a photo opens the library and uploads the asset', async () => {
  const view = await renderScreen();

  await fireEvent.press(view.getByText('Add photo'));

  await waitFor(() => expect(uploadPhotoMock).toHaveBeenCalledWith('file://new.jpg'));
  expect(launchLibrary).toHaveBeenCalled();
});
