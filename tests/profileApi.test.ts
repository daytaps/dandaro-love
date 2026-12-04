jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: { getSession: jest.fn() },
    from: jest.fn(),
  },
}));

import { supabase } from '../src/lib/supabase';
import { createProfile, getMyProfile, updateProfile } from '../src/features/profile/profileApi';

const auth = supabase.auth as unknown as { getSession: jest.Mock };
const fromMock = supabase.from as unknown as jest.Mock;

function verifiedSession(overrides: Record<string, unknown> = {}) {
  auth.getSession.mockResolvedValue({
    data: {
      session: {
        user: {
          id: 'user-1',
          phone_confirmed_at: '2026-01-01T00:00:00Z',
          email_confirmed_at: '2026-01-01T00:00:00Z',
          ...overrides,
        },
      },
    },
  });
}

function insertReturns(row: unknown) {
  const single = jest.fn().mockResolvedValue({ data: row, error: null });
  const select = jest.fn(() => ({ single }));
  const insert = jest.fn(() => ({ select }));
  fromMock.mockReturnValue({ insert });
  return insert;
}

function insertSpyWithoutResult() {
  const insert = jest.fn();
  fromMock.mockReturnValue({ insert });
  return insert;
}

beforeEach(() => {
  jest.clearAllMocks();
});

test('rejects an underage birth date before writing', async () => {
  verifiedSession();
  const insert = insertSpyWithoutResult();

  await expect(createProfile({ displayName: 'Test', birthDate: '2020-01-01' })).rejects.toThrow();
  expect(insert).not.toHaveBeenCalled();
});

test('preserves non-ASCII and apostrophe names unchanged', async () => {
  verifiedSession();
  const insert = insertReturns({
    id: 'user-1',
    display_name: "Nhàkarédzo O'Brien",
    birth_date: '2000-01-01',
  });

  const row = await createProfile({
    displayName: "Nhàkarédzo O'Brien",
    birthDate: '2000-01-01',
  });

  expect(row.display_name).toBe("Nhàkarédzo O'Brien");
  expect(insert).toHaveBeenCalledWith({
    id: 'user-1',
    display_name: "Nhàkarédzo O'Brien",
    birth_date: '2000-01-01',
  });
});

test('unauthenticated call throws and writes nothing', async () => {
  auth.getSession.mockResolvedValue({ data: { session: null } });
  const insert = insertSpyWithoutResult();

  await expect(createProfile({ displayName: 'Test', birthDate: '2000-01-01' })).rejects.toThrow();
  expect(insert).not.toHaveBeenCalled();
});

test('blocks profile when only phone is verified (email unverified)', async () => {
  verifiedSession({ email_confirmed_at: null });
  const insert = insertSpyWithoutResult();

  await expect(createProfile({ displayName: 'Test', birthDate: '2000-01-01' })).rejects.toThrow();
  expect(insert).not.toHaveBeenCalled();
});

test('blocks profile when only email is verified (phone unverified)', async () => {
  verifiedSession({ phone_confirmed_at: null });
  const insert = insertSpyWithoutResult();

  await expect(createProfile({ displayName: 'Test', birthDate: '2000-01-01' })).rejects.toThrow();
  expect(insert).not.toHaveBeenCalled();
});

test('rejects a blank display name', async () => {
  verifiedSession();
  const insert = insertSpyWithoutResult();

  await expect(createProfile({ displayName: '   ', birthDate: '2000-01-01' })).rejects.toThrow();
  expect(insert).not.toHaveBeenCalled();
});

test('rejects a non-existent calendar date such as 1990-02-31', async () => {
  verifiedSession();
  const insert = insertSpyWithoutResult();

  await expect(createProfile({ displayName: 'Test', birthDate: '1990-02-31' })).rejects.toThrow();
  expect(insert).not.toHaveBeenCalled();
});

test('rejects a non-padded date such as 2000-1-1', async () => {
  verifiedSession();
  const insert = insertSpyWithoutResult();

  await expect(createProfile({ displayName: 'Test', birthDate: '2000-1-1' })).rejects.toThrow();
  expect(insert).not.toHaveBeenCalled();
});

test('updateProfile rejects an unknown gender', async () => {
  verifiedSession();
  await expect(
    updateProfile({
      displayName: 'A',
      gender: 'robot' as never,
      interestedIn: null,
      intention: null,
      cityId: null,
      bio: null,
    })
  ).rejects.toThrow();
});

test('updateProfile rejects a bio over 500 characters', async () => {
  verifiedSession();
  await expect(
    updateProfile({
      displayName: 'A',
      gender: null,
      interestedIn: null,
      intention: null,
      cityId: null,
      bio: 'x'.repeat(501),
    })
  ).rejects.toThrow();
});

test('updateProfile rejects a non-UUID city id', async () => {
  verifiedSession();
  const update = jest.fn();
  fromMock.mockReturnValue({ update });

  await expect(
    updateProfile({
      displayName: 'A',
      gender: null,
      interestedIn: null,
      intention: null,
      cityId: 'city-1',
      bio: null,
    })
  ).rejects.toThrow('Choose a valid city.');
  expect(update).not.toHaveBeenCalled();
});

test('updateProfile trims, maps and writes valid fields', async () => {
  verifiedSession();
  const payload = {
    display_name: 'A',
    gender: 'woman',
    interested_in: 'men',
    intention: 'long_term',
    city_id: '11111111-1111-4111-8111-111111111111',
    bio: 'Hello',
  };
  const single = jest.fn().mockResolvedValue({ data: { id: 'user-1', ...payload }, error: null });
  const select = jest.fn(() => ({ single }));
  const eq = jest.fn(() => ({ select }));
  const update = jest.fn(() => ({ eq }));
  fromMock.mockReturnValue({ update });

  await updateProfile({
    displayName: '  A  ',
    gender: 'woman',
    interestedIn: 'men',
    intention: 'long_term',
    cityId: '11111111-1111-4111-8111-111111111111',
    bio: ' Hello ',
  });

  expect(update).toHaveBeenCalledWith(payload);
  expect(eq).toHaveBeenCalledWith('id', 'user-1');
});

test('getMyProfile returns the city name when city_id is set', async () => {
  verifiedSession();

  const profileRow = {
    id: 'user-1',
    display_name: 'A',
    birth_date: '2000-01-01',
    gender: null,
    interested_in: null,
    intention: null,
    city_id: '11111111-1111-4111-8111-111111111111',
    bio: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };

  fromMock.mockImplementation((table: string) => {
    if (table === 'profiles') {
      return {
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            maybeSingle: jest.fn().mockResolvedValue({ data: profileRow, error: null }),
          })),
        })),
      };
    }

    if (table === 'cities') {
      return {
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            maybeSingle: jest.fn().mockResolvedValue({ data: { name: 'Harare' }, error: null }),
          })),
        })),
      };
    }

    if (table === 'photos') {
      return {
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            order: jest.fn(() => ({
              order: jest.fn().mockResolvedValue({ data: [], error: null }),
            })),
          })),
        })),
      };
    }

    throw new Error(`Unexpected table ${table}`);
  });

  const result = await getMyProfile();

  expect(result?.city_name).toBe('Harare');
  expect(result?.city_id).toBe('11111111-1111-4111-8111-111111111111');
  expect(fromMock).toHaveBeenCalledWith('cities');
});

test('getMyProfile returns null when the user has no profile row', async () => {
  verifiedSession();
  fromMock.mockReturnValue({
    select: jest.fn(() => ({
      eq: jest.fn(() => ({
        maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
      })),
    })),
  });

  await expect(getMyProfile()).resolves.toBeNull();
});
