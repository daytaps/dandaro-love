import { isEligibleForDating } from '../src/lib/age';

const now = new Date('2026-12-01T12:00:00Z');

test('exactly 18th birthday today is eligible', () => {
  expect(isEligibleForDating(new Date('2008-12-01T00:00:00Z'), now)).toBe(true);
});

test('one day short of 18 is not eligible', () => {
  expect(isEligibleForDating(new Date('2008-12-02T00:00:00Z'), now)).toBe(false);
});

test('18th birthday yesterday is eligible', () => {
  expect(isEligibleForDating(new Date('2008-11-30T00:00:00Z'), now)).toBe(true);
});

test('29 February birth before the birthday in a non-leap year is not eligible', () => {
  expect(
    isEligibleForDating(new Date('2008-02-29T00:00:00Z'), new Date('2026-02-28T12:00:00Z'))
  ).toBe(false);
});

test('29 February birth on or after 1 March in a non-leap year is eligible', () => {
  expect(
    isEligibleForDating(new Date('2008-02-29T00:00:00Z'), new Date('2026-03-01T12:00:00Z'))
  ).toBe(true);
});

test('honours a custom minimum age', () => {
  expect(isEligibleForDating(new Date('2005-12-01T00:00:00Z'), now, 21)).toBe(true);
  expect(isEligibleForDating(new Date('2005-12-02T00:00:00Z'), now, 21)).toBe(false);
});
