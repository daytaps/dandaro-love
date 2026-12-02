jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: { getSession: jest.fn() },
    from: jest.fn(),
    storage: { from: jest.fn() },
  },
}));

jest.mock('expo-image-manipulator', () => ({
  manipulateAsync: jest.fn(),
  SaveFormat: { JPEG: 'jpeg' },
}));

jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(() => 'photo-1'),
}));

import * as ImageManipulator from 'expo-image-manipulator';
import { supabase } from '../src/lib/supabase';
import { uploadPhoto } from '../src/features/profile/photoApi';

const auth = supabase.auth as unknown as { getSession: jest.Mock };
const fromMock = supabase.from as unknown as jest.Mock;
const storageFrom = supabase.storage.from as unknown as jest.Mock;
const manipulateAsync = ImageManipulator.manipulateAsync as unknown as jest.Mock;

function verifiedSession() {
  auth.getSession.mockResolvedValue({
    data: {
      session: {
        user: {
          id: 'user-1',
          phone_confirmed_at: '2026-01-01T00:00:00Z',
          email_confirmed_at: '2026-01-01T00:00:00Z',
        },
      },
    },
  });
}

function resizeReturns(uri: string) {
  manipulateAsync.mockResolvedValue({ uri, width: 1080, height: 810 });
}

beforeEach(() => {
  jest.clearAllMocks();
});

test('resizes, uploads and inserts a photo row for the current user', async () => {
  verifiedSession();
  resizeReturns('file://small.jpg');

  const upload = jest.fn().mockResolvedValue({ error: null });
  storageFrom.mockReturnValue({ upload });

  const insert = jest.fn().mockResolvedValue({ error: null });
  fromMock.mockReturnValue({ insert });

  await uploadPhoto('file://big.jpg');

  expect(manipulateAsync).toHaveBeenCalledWith(
    'file://big.jpg',
    [{ resize: { width: 1080 } }],
    expect.objectContaining({ compress: 0.8 })
  );
  expect(storageFrom).toHaveBeenCalledWith('profile-photos');
  expect(upload).toHaveBeenCalledWith(
    'user-1/photo-1.jpg',
    'file://small.jpg',
    expect.objectContaining({ contentType: 'image/jpeg', upsert: false })
  );
  expect(insert).toHaveBeenCalledWith({
    id: 'photo-1',
    profile_id: 'user-1',
    storage_path: 'user-1/photo-1.jpg',
    position: 0,
  });
});

test('does not insert a row when the upload fails', async () => {
  verifiedSession();
  resizeReturns('file://small.jpg');

  const upload = jest.fn().mockResolvedValue({ error: { message: 'upload failed' } });
  storageFrom.mockReturnValue({ upload });

  const insert = jest.fn().mockResolvedValue({ error: null });
  fromMock.mockReturnValue({ insert });

  await expect(uploadPhoto('file://big.jpg')).rejects.toThrow('upload failed');
  expect(insert).not.toHaveBeenCalled();
});

test('unauthenticated call throws before resizing', async () => {
  auth.getSession.mockResolvedValue({ data: { session: null } });

  await expect(uploadPhoto('file://big.jpg')).rejects.toThrow();
  expect(manipulateAsync).not.toHaveBeenCalled();
});
