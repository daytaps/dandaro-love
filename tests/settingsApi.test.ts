jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: { getSession: jest.fn() },
    from: jest.fn(),
  },
}));

import { supabase } from '../src/lib/supabase';
import { DEFAULT_SETTINGS } from '../src/features/discovery/discoveryOptions';
import { getMySettings, saveSettings } from '../src/features/discovery/settingsApi';

const auth = supabase.auth as unknown as { getSession: jest.Mock };
const fromMock = supabase.from as unknown as jest.Mock;

function signedIn() {
  auth.getSession.mockResolvedValue({
    data: { session: { user: { id: 'user-1' } } },
  });
}

function settingsRow(overrides: Record<string, unknown> = {}) {
  return {
    user_id: 'user-1',
    discoverable: true,
    min_age: 18,
    max_age: 99,
    max_distance_km: 50,
    intention: null,
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

test('returns defaults when the user has no settings row', async () => {
  signedIn();
  fromMock.mockReturnValue({
    select: jest.fn(() => ({
      eq: jest.fn(() => ({
        maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
      })),
    })),
  });

  await expect(getMySettings()).resolves.toEqual(DEFAULT_SETTINGS);
});

test('maps a settings row', async () => {
  signedIn();
  fromMock.mockReturnValue({
    select: jest.fn(() => ({
      eq: jest.fn(() => ({
        maybeSingle: jest.fn().mockResolvedValue({
          data: settingsRow({
            discoverable: false,
            min_age: 21,
            max_age: 40,
            max_distance_km: null,
            intention: 'friends',
          }),
          error: null,
        }),
      })),
    })),
  });

  await expect(getMySettings()).resolves.toEqual({
    discoverable: false,
    minAge: 21,
    maxAge: 40,
    maxDistanceKm: null,
    intention: 'friends',
  });
});

test('rejects invalid ranges before writing', async () => {
  signedIn();

  await expect(saveSettings({ ...DEFAULT_SETTINGS, minAge: 17 })).rejects.toThrow();
  await expect(saveSettings({ ...DEFAULT_SETTINGS, minAge: 40, maxAge: 30 })).rejects.toThrow();
  await expect(saveSettings({ ...DEFAULT_SETTINGS, maxDistanceKm: 30 })).rejects.toThrow();
  expect(fromMock).not.toHaveBeenCalled();
});

test('upserts snake_case columns', async () => {
  signedIn();
  const single = jest.fn().mockResolvedValue({
    data: settingsRow({
      discoverable: false,
      min_age: 21,
      max_age: 40,
      max_distance_km: null,
      intention: 'friends',
    }),
    error: null,
  });
  const select = jest.fn(() => ({ single }));
  const upsert = jest.fn(() => ({ select }));
  fromMock.mockReturnValue({ upsert });

  await saveSettings({
    discoverable: false,
    minAge: 21,
    maxAge: 40,
    maxDistanceKm: null,
    intention: 'friends',
  });

  expect(upsert).toHaveBeenCalledWith(
    {
      user_id: 'user-1',
      discoverable: false,
      min_age: 21,
      max_age: 40,
      max_distance_km: null,
      intention: 'friends',
    },
    { onConflict: 'user_id' }
  );
});
