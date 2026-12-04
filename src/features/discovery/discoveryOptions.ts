export const AGE_MIN = 18;
export const AGE_MAX = 99;
export const DEFAULT_MAX_DISTANCE_KM = 50;

export const DISTANCE_TIERS = [
  { value: 0, label: 'Same city' },
  { value: 25, label: 'Within 25 km' },
  { value: 50, label: 'Within 50 km' },
  { value: 100, label: 'Within 100 km' },
  { value: null, label: 'Any distance' },
] as const;

export const DEFAULT_SETTINGS = {
  discoverable: true,
  minAge: AGE_MIN,
  maxAge: AGE_MAX,
  maxDistanceKm: DEFAULT_MAX_DISTANCE_KM,
  intention: null,
} as const;
