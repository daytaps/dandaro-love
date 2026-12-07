import { normalizeE164, parsePhoneInput } from '../src/lib/phone';

test('strips spaces from an E.164 number', () => {
  expect(normalizeE164('+27 82 123 4567')).toBe('+27821234567');
});

test('local ZA format becomes E.164', () => {
  expect(normalizeE164('0821234567', 'ZA')).toBe('+27821234567');
});

test('lower-case default country is normalised', () => {
  expect(normalizeE164('0821234567', 'za')).toBe('+27821234567');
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

test('00 prefix is treated as international', () => {
  expect(normalizeE164('0027821234567', 'ZA')).toBe('+27821234567');
});

test('parsePhoneInput previews a local ZA mobile in international format', () => {
  expect(parsePhoneInput('0620197353')).toEqual({
    e164: '+27620197353',
    international: '+27 62 019 7353',
    national: '062 019 7353',
  });
});

test('parsePhoneInput returns null for an invalid number', () => {
  expect(parsePhoneInput('not-a-number')).toBeNull();
});

test('parsePhoneInput needs a default country for a local number', () => {
  expect(parsePhoneInput('0821234567', 'US')).toBeNull();
});
