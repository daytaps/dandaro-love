import { GENDERS, INTENTIONS } from '../src/features/profile/profileOptions';
import {
  DEFAULT_SETTINGS,
  DISTANCE_TIERS,
} from '../src/features/discovery/discoveryOptions';

test('genders use canonical values', () => {
  expect(GENDERS.map((option) => option.value)).toEqual(['woman', 'man', 'nonbinary']);
});

test('intentions use canonical values', () => {
  expect(INTENTIONS.map((option) => option.value)).toEqual([
    'long_term',
    'short_term',
    'friends',
    'figuring_out',
  ]);
});

test('distance tiers use expected values', () => {
  expect(DISTANCE_TIERS.map((tier) => tier.value)).toEqual([0, 25, 50, 100, null]);
});

test('default settings use expected values', () => {
  expect(DEFAULT_SETTINGS).toEqual({
    discoverable: true,
    minAge: 18,
    maxAge: 99,
    maxDistanceKm: 50,
    intention: null,
  });
});
