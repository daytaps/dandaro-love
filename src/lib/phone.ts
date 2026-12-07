import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

export type ParsedPhone = {
  e164: string;
  international: string;
  national: string;
};

export function parsePhoneInput(raw: string, defaultCountry = 'ZA'): ParsedPhone | null {
  const cleaned = raw.trim().replace(/[\s\-.()]/g, '');
  if (!cleaned) return null;

  const country = defaultCountry.toUpperCase() as CountryCode;

  let parsed;
  if (cleaned.startsWith('00')) {
    parsed = parsePhoneNumberFromString(`+${cleaned.slice(2)}`);
  } else if (cleaned.startsWith('+')) {
    parsed = parsePhoneNumberFromString(cleaned);
  } else {
    const asInternational = parsePhoneNumberFromString(`+${cleaned}`);
    parsed = asInternational?.isValid()
      ? asInternational
      : parsePhoneNumberFromString(cleaned, country);
  }

  if (!parsed || !parsed.isValid()) return null;

  return {
    e164: parsed.number,
    international: parsed.formatInternational(),
    national: parsed.formatNational(),
  };
}

export function normalizeE164(raw: string, defaultCountry?: string): string | null {
  const cleaned = raw.trim().replace(/[\s\-.()]/g, '');
  if (!cleaned) return null;

  const isInternational = cleaned.startsWith('+') || cleaned.startsWith('00');
  if (!isInternational && !defaultCountry) return null;

  return parsePhoneInput(raw, defaultCountry)?.e164 ?? null;
}
