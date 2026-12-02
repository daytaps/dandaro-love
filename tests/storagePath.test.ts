import { isProfilePhotoPath, profilePhotoPath } from '../src/lib/storagePath';

test('builds an owner-folder path from a generated id', () => {
  expect(profilePhotoPath('user-1', 'photo-1')).toBe('user-1/photo-1.jpg');
});

test('rejects traversal and foreign paths', () => {
  expect(isProfilePhotoPath('user-1', 'user-1/photo-1.jpg')).toBe(true);
  expect(isProfilePhotoPath('user-1', 'user-2/photo-1.jpg')).toBe(false);
  expect(isProfilePhotoPath('user-1', 'user-1/../user-2/photo-1.jpg')).toBe(false);
  expect(isProfilePhotoPath('user-1', 'user-1\\photo-1.jpg')).toBe(false);
});
