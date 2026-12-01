import { normalizeE164 } from '../src/lib/phone';

test('strips spaces from an E.164 number', () => {
  expect(normalizeE164('+27 82 123 4567')).toBe('+27821234567');
});

test('local ZA format becomes E.164', () => {
  expect(normalizeE164('0821234567', 'ZA')).toBe('+27821234567');
});

test('garbage returns null', () => {
  expect(normalizeE164('not-a-number')).toBeNull();
});

test('too-short numbers return null', () => {
  expect(normalizeE164('+123')).toBeNull();
});

test('international digits without plus are not double-prefixed', () => {
  expect(normalizeE164('27821234567', 'ZA')).toBe('+27821234567');
});
