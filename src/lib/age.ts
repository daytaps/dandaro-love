import { MIN_AGE } from './constants';

export function isEligibleForDating(
  birthDate: Date,
  now: Date,
  minAge: number = MIN_AGE
): boolean {
  const bm = birthDate.getUTCMonth();
  const bd = birthDate.getUTCDate();
  const nm = now.getUTCMonth();
  const nd = now.getUTCDate();

  const age = now.getUTCFullYear() - birthDate.getUTCFullYear();

  if (age > minAge) return true;
  if (age < minAge) return false;

  // Same birth year offset: eligible once the calendar birthday is reached.
  // A 29 February birth is not reached until 1 March in a non-leap year.
  if (nm > bm) return true;
  if (nm < bm) return false;
  return nd >= bd;
}
