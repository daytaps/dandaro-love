import { supabase } from '../../lib/supabase';
import { isEligibleForDating } from '../../lib/age';
import type { ProfileRow, PhotoRow } from '../../types/db';
import {
  GENDERS,
  INTERESTED_IN,
  INTENTIONS,
  type Gender,
  type InterestedIn,
  type Intention,
} from './profileOptions';

export type CreateProfileInput = {
  displayName: string;
  birthDate: string;
};

export type UpdateProfileInput = {
  displayName: string;
  gender: Gender | null;
  interestedIn: InterestedIn | null;
  intention: Intention | null;
  cityId: string | null;
  bio: string | null;
};

export type ProfileWithPhotos = ProfileRow & {
  photos: PhotoRow[];
  city_name: string | null;
};

const GENDER_VALUES = GENDERS.map((option) => option.value);
const INTERESTED_IN_VALUES = INTERESTED_IN.map((option) => option.value);
const INTENTION_VALUES = INTENTIONS.map((option) => option.value);

async function getVerifiedUserId(): Promise<string> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw new Error(sessionError.message);

  const user = sessionData.session?.user;
  if (!user) throw new Error('You must be signed in to manage your profile.');

  if (!user.phone_confirmed_at || !user.email_confirmed_at) {
    throw new Error('Verify both your phone and email before creating a profile.');
  }

  return user.id;
}

export async function createProfile(input: CreateProfileInput): Promise<ProfileRow> {
  const userId = await getVerifiedUserId();

  const displayName = input.displayName.trim();
  if (!displayName) throw new Error('Enter a display name.');

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.birthDate)) {
    throw new Error('Use the date format YYYY-MM-DD.');
  }

  const birthDate = new Date(`${input.birthDate}T00:00:00Z`);
  if (Number.isNaN(birthDate.getTime()) || birthDate.toISOString().slice(0, 10) !== input.birthDate) {
    throw new Error('Enter a valid birth date.');
  }

  if (!isEligibleForDating(birthDate, new Date())) {
    throw new Error('You must be at least 18 to create a profile.');
  }

  const { data: row, error } = await supabase
    .from('profiles')
    .insert({ id: userId, display_name: displayName, birth_date: input.birthDate })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return row as ProfileRow;
}

export async function updateProfile(input: UpdateProfileInput): Promise<ProfileRow> {
  const userId = await getVerifiedUserId();

  const displayName = input.displayName.trim();
  if (!displayName) throw new Error('Enter a display name.');

  if (input.gender !== null && !GENDER_VALUES.includes(input.gender)) {
    throw new Error('Choose a valid gender.');
  }

  if (input.interestedIn !== null && !INTERESTED_IN_VALUES.includes(input.interestedIn)) {
    throw new Error('Choose who you are interested in.');
  }

  if (input.intention !== null && !INTENTION_VALUES.includes(input.intention)) {
    throw new Error('Choose a valid intention.');
  }

  if (
    input.cityId !== null &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.cityId)
  ) {
    throw new Error('Choose a valid city.');
  }

  const bio = input.bio?.trim() || null;
  if (bio !== null && bio.length > 500) {
    throw new Error('Keep your bio to 500 characters or fewer.');
  }

  const { data: row, error } = await supabase
    .from('profiles')
    .update({
      display_name: displayName,
      gender: input.gender,
      interested_in: input.interestedIn,
      intention: input.intention,
      city_id: input.cityId,
      bio,
    })
    .eq('id', userId)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return row as ProfileRow;
}

export async function getMyProfile(): Promise<ProfileWithPhotos | null> {
  const userId = await getVerifiedUserId();

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (profileError) throw new Error(profileError.message);
  if (!profile) return null;

  const profileRow = profile as ProfileRow;

  let cityName: string | null = null;
  if (profileRow.city_id) {
    const { data: city, error: cityError } = await supabase
      .from('cities')
      .select('name')
      .eq('id', profileRow.city_id)
      .maybeSingle();

    if (cityError) throw new Error(cityError.message);
    cityName = (city as { name: string } | null)?.name ?? null;
  }

  const { data: photos, error: photosError } = await supabase
    .from('photos')
    .select('*')
    .eq('profile_id', userId)
    .order('position', { ascending: true })
    .order('created_at', { ascending: true });

  if (photosError) throw new Error(photosError.message);

  return {
    ...profileRow,
    photos: (photos as PhotoRow[]) ?? [],
    city_name: cityName,
  };
}
