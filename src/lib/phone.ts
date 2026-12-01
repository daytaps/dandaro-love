const COUNTRY_CODES: Record<string, string> = { ZA: '27' };

export function normalizeE164(raw: string, defaultCountry?: string): string | null {
  const cleaned = raw.replace(/[\s\-()]/g, '');
  if (!cleaned) return null;

  let digits: string;
  if (cleaned.startsWith('+')) {
    digits = cleaned.slice(1);
  } else {
    const code = defaultCountry ? COUNTRY_CODES[defaultCountry.toUpperCase()] : undefined;
    if (!code) return null;
    const national = cleaned.startsWith('0') ? cleaned.slice(1) : cleaned;
    digits = national.startsWith(code) ? national : code + national;
  }

  if (!/^\d+$/.test(digits)) return null;
  if (digits.length < 7 || digits.length > 15) return null;

  return `+${digits}`;
}
