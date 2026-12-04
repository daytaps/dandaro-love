jest.mock('expo-router', () => ({
  router: { back: jest.fn() },
}));

jest.mock('../src/features/discovery/settingsApi', () => ({
  getMySettings: jest.fn(),
  saveSettings: jest.fn(),
}));

import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { getMySettings, saveSettings } from '../src/features/discovery/settingsApi';
import { DEFAULT_SETTINGS } from '../src/features/discovery/discoveryOptions';
import FiltersScreen from '../app/(app)/filters';

const getMySettingsMock = getMySettings as jest.Mock;
const saveSettingsMock = saveSettings as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
});

test('loads defaults and saves age, distance, intention, and visibility', async () => {
  getMySettingsMock.mockResolvedValue(DEFAULT_SETTINGS);
  saveSettingsMock.mockResolvedValue(DEFAULT_SETTINGS);

  const view = await render(<FiltersScreen />);
  await view.findByText('Filters');

  await fireEvent.changeText(view.getByPlaceholderText('Min age'), '21');
  await fireEvent.changeText(view.getByPlaceholderText('Max age'), '40');
  await fireEvent.press(view.getByText('Within 100 km'));
  await fireEvent.press(view.getByText('Friends first'));
  await fireEvent.press(view.getByText('Save'));

  await waitFor(() =>
    expect(saveSettingsMock).toHaveBeenCalledWith({
      discoverable: true,
      minAge: 21,
      maxAge: 40,
      maxDistanceKm: 100,
      intention: 'friends',
    })
  );
});

test('rejects an out-of-range age without saving', async () => {
  getMySettingsMock.mockResolvedValue(DEFAULT_SETTINGS);

  const view = await render(<FiltersScreen />);
  await view.findByText('Filters');

  await fireEvent.changeText(view.getByPlaceholderText('Min age'), '17');
  await fireEvent.press(view.getByText('Save'));

  expect(await view.findByText('Age must be between 18 and 99.')).toBeTruthy();
  expect(saveSettingsMock).not.toHaveBeenCalled();
});
