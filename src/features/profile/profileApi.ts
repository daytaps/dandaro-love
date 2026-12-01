import { supabase } from '../../lib/supabase';
import { isEligibleForDating } from '../../lib/age';
import type { ProfileRow } from '../../types/db';

export type CreateProfileInput = {
  displayName: string;
  birthDate: string;
};

export async function createProfile(input: CreateProfileInput): Promise<ProfileRow> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw new Error(sessionError.message);

  const user = sessionData.session?.user;
  if (!user) throw new Error('You must be signed in to create a profile.');

  if (!user.phone_confirmed_at || !user.email_confirmed_at) {
    throw new Error('Verify both your phone and email before creating a profile.');
  }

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
    .insert({ id: user.id, display_name: displayName, birth_date: input.birthDate })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return row as ProfileRow;
}
