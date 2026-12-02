jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: { getSession: jest.fn() },
    from: jest.fn(),
    rpc: jest.fn(),
    storage: { from: jest.fn() },
  },
}));

jest.mock('../src/lib/signedUrlCache', () => ({
  signedUrlCache: {
    get: jest.fn(),
    set: jest.fn(),
    clear: jest.fn(),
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
import { signedUrlCache } from '../src/lib/signedUrlCache';
import {
  deletePhoto,
  getSignedPhotoUrl,
  setMainPhoto,
  uploadPhoto,
} from '../src/features/profile/photoApi';

const auth = supabase.auth as unknown as { getSession: jest.Mock };
const fromMock = supabase.from as unknown as jest.Mock;
const rpc = supabase.rpc as unknown as jest.Mock;
const storageFrom = supabase.storage.from as unknown as jest.Mock;
const manipulateAsync = ImageManipulator.manipulateAsync as unknown as jest.Mock;
const cacheGet = signedUrlCache.get as unknown as jest.Mock;
const cacheSet = signedUrlCache.set as unknown as jest.Mock;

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

test('deletePhoto removes the row and the stored object', async () => {
  rpc.mockResolvedValue({ data: 'user-1/photo-1.jpg', error: null });
  const remove = jest.fn().mockResolvedValue({ error: null });
  storageFrom.mockReturnValue({ remove });

  await deletePhoto('photo-1');

  expect(rpc).toHaveBeenCalledWith('delete_photo', { p_photo_id: 'photo-1' });
  expect(storageFrom).toHaveBeenCalledWith('profile-photos');
  expect(remove).toHaveBeenCalledWith(['user-1/photo-1.jpg']);
});

test('deletePhoto does not throw when storage removal fails', async () => {
  rpc.mockResolvedValue({ data: 'user-1/photo-1.jpg', error: null });
  const remove = jest.fn().mockRejectedValue(new Error('storage down'));
  storageFrom.mockReturnValue({ remove });

  await expect(deletePhoto('photo-1')).resolves.toBeUndefined();
});

test('setMainPhoto calls the RPC', async () => {
  rpc.mockResolvedValue({ data: null, error: null });

  await setMainPhoto('photo-1');

  expect(rpc).toHaveBeenCalledWith('set_main_photo', { p_photo_id: 'photo-1' });
});

test('getSignedPhotoUrl caches the signed URL', async () => {
  verifiedSession();
  cacheGet.mockReturnValueOnce(null).mockReturnValueOnce('https://signed');

  const createSignedUrl = jest
    .fn()
    .mockResolvedValue({ data: { signedUrl: 'https://signed' }, error: null });
  storageFrom.mockReturnValue({ createSignedUrl });

  await getSignedPhotoUrl('user-1/photo-1.jpg');
  const second = await getSignedPhotoUrl('user-1/photo-1.jpg');

  expect(createSignedUrl).toHaveBeenCalledTimes(1);
  expect(createSignedUrl).toHaveBeenCalledWith('user-1/photo-1.jpg', 3600);
  expect(cacheSet).toHaveBeenCalledWith('user-1:user-1/photo-1.jpg', 'https://signed', 3600);
  expect(second).toBe('https://signed');
});
