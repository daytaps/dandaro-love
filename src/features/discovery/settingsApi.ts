import { supabase } from '../../lib/supabase';
import type { SettingsRow } from '../../types/db';
import { INTENTIONS, type Intention } from '../profile/profileOptions';
import { AGE_MAX, AGE_MIN, DEFAULT_SETTINGS, DISTANCE_TIERS } from './discoveryOptions';

export type DiscoverySettings = {
  discoverable: boolean;
  minAge: number;
  maxAge: number;
  maxDistanceKm: number | null;
  intention: Intention | null;
};

const INTENTION_VALUES = INTENTIONS.map((option) => option.value);
const DISTANCE_VALUES: (number | null)[] = DISTANCE_TIERS.map((tier) => tier.value);

async function getUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error(error.message);

  const user = data.session?.user;
  if (!user) throw new Error('You must be signed in to manage your settings.');

  return user.id;
}

function mapSettings(row: SettingsRow): DiscoverySettings {
  return {
    discoverable: row.discoverable,
    minAge: row.min_age,
    maxAge: row.max_age,
    maxDistanceKm: row.max_distance_km,
    intention: row.intention as Intention | null,
  };
}

export async function getMySettings(): Promise<DiscoverySettings> {
  const userId = await getUserId();

  const { data, error } = await supabase
    .from('settings')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return { ...DEFAULT_SETTINGS };

  return mapSettings(data as SettingsRow);
}

export async function saveSettings(input: DiscoverySettings): Promise<DiscoverySettings> {
  if (!Number.isInteger(input.minAge) || input.minAge < AGE_MIN || input.minAge > AGE_MAX) {
    throw new Error(`Minimum age must be between ${AGE_MIN} and ${AGE_MAX}.`);
  }

  if (!Number.isInteger(input.maxAge) || input.maxAge < AGE_MIN || input.maxAge > AGE_MAX) {
    throw new Error(`Maximum age must be between ${AGE_MIN} and ${AGE_MAX}.`);
  }

  if (input.minAge > input.maxAge) {
    throw new Error('Minimum age cannot be greater than maximum age.');
  }

  if (input.maxDistanceKm !== null && !DISTANCE_VALUES.includes(input.maxDistanceKm)) {
    throw new Error('Choose a valid distance.');
  }

  if (input.intention !== null && !INTENTION_VALUES.includes(input.intention)) {
    throw new Error('Choose a valid intention.');
  }

  const userId = await getUserId();

  const { data, error } = await supabase
    .from('settings')
    .upsert(
      {
        user_id: userId,
        discoverable: input.discoverable,
        min_age: input.minAge,
        max_age: input.maxAge,
        max_distance_km: input.maxDistanceKm,
        intention: input.intention,
      },
      { onConflict: 'user_id' }
    )
    .select()
    .single();

  if (error) throw new Error(error.message);
  return mapSettings(data as SettingsRow);
}
