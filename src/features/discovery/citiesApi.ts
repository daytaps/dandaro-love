import { supabase } from '../../lib/supabase';
import type { Database } from '../../types/db';

export type City = {
  id: string;
  name: string;
  countryCode: string;
  latitude: number;
  longitude: number;
};

type CityRow = Database['public']['Tables']['cities']['Row'];

export async function listCities(): Promise<City[]> {
  const { data, error } = await supabase
    .from('cities')
    .select('id, name, country_code, latitude, longitude')
    .order('name', { ascending: true });

  if (error) throw new Error(error.message);

  return ((data as CityRow[]) ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    countryCode: row.country_code,
    latitude: row.latitude,
    longitude: row.longitude,
  }));
}
