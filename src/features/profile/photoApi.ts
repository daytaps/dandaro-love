import * as ImageManipulator from 'expo-image-manipulator';
import { randomUUID } from 'expo-crypto';
import { supabase } from '../../lib/supabase';
import { profilePhotoPath } from '../../lib/storagePath';
import { signedUrlCache } from '../../lib/signedUrlCache';
import type { PhotoRow } from '../../types/db';

export const PHOTO_BUCKET = 'profile-photos';
const MAX_LONG_EDGE = 1080;
const JPEG_QUALITY = 0.8;
const SIGNED_URL_TTL_SECONDS = 3600;

async function currentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error(error.message);

  const user = data.session?.user;
  if (!user) throw new Error('You must be signed in to upload photos.');

  return user.id;
}

export async function uploadPhoto(pickedUri: string): Promise<PhotoRow> {
  const userId = await currentUserId();

  const result = await ImageManipulator.manipulateAsync(
    pickedUri,
    [{ resize: { width: MAX_LONG_EDGE } }],
    { compress: JPEG_QUALITY, format: ImageManipulator.SaveFormat.JPEG }
  );

  const photoId = randomUUID();
  const storagePath = profilePhotoPath(userId, photoId);

  const { error: uploadError } = await supabase.storage
    .from(PHOTO_BUCKET)
    .upload(storagePath, result.uri, { contentType: 'image/jpeg', upsert: false });

  if (uploadError) throw new Error(uploadError.message);

  const { error: insertError } = await supabase
    .from('photos')
    .insert({ id: photoId, profile_id: userId, storage_path: storagePath, position: 0 });

  if (insertError) throw new Error(insertError.message);

  return {
    id: photoId,
    profile_id: userId,
    storage_path: storagePath,
    position: 0,
    is_main: false,
    created_at: new Date().toISOString(),
  };
}

export async function deletePhoto(photoId: string): Promise<void> {
  const { data: path, error } = await supabase.rpc('delete_photo', { p_photo_id: photoId });
  if (error) throw new Error(error.message);

  if (path) {
    try {
      await supabase.storage.from(PHOTO_BUCKET).remove([path]);
    } catch {
      // Best effort: the row is already gone, so a storage failure is non-fatal.
    }
  }
}

export async function setMainPhoto(photoId: string): Promise<void> {
  const { error } = await supabase.rpc('set_main_photo', { p_photo_id: photoId });
  if (error) throw new Error(error.message);
}

export async function getSignedPhotoUrl(path: string): Promise<string> {
  const userId = await currentUserId();
  const key = `${userId}:${path}`;

  const cached = signedUrlCache.get(key);
  if (cached) return cached;

  const { data, error } = await supabase.storage
    .from(PHOTO_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);

  if (error) throw new Error(error.message);

  signedUrlCache.set(key, data.signedUrl, SIGNED_URL_TTL_SECONDS);
  return data.signedUrl;
}
