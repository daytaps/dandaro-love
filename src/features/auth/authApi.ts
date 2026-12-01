import { supabase } from '../../lib/supabase';
import { normalizeE164 } from '../../lib/phone';

function normalizeEmail(email: string): string | null {
  const value = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return null;
  return value;
}

function requirePhone(phone: string): string {
  const normalized = normalizeE164(phone) ?? normalizeE164(phone, 'ZA');
  if (!normalized) throw new Error('Enter a valid phone number.');
  return normalized;
}

export async function requestPhoneOtp(phone: string): Promise<void> {
  const normalized = requirePhone(phone);
  const { error } = await supabase.auth.signInWithOtp({ phone: normalized });
  if (error) throw new Error(error.message);
}

export async function verifyPhoneOtp(phone: string, token: string): Promise<void> {
  const normalized = requirePhone(phone);
  if (!token.trim()) throw new Error('Enter the code.');
  const { error } = await supabase.auth.verifyOtp({
    phone: normalized,
    token: token.trim(),
    type: 'sms',
  });
  if (error) throw new Error(error.message);
}

export async function requestEmailOtp(email: string): Promise<void> {
  const normalized = normalizeEmail(email);
  if (!normalized) throw new Error('Enter a valid email address.');

  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Verify your phone number first.');

  const { error } = await supabase.auth.updateUser({ email: normalized });
  if (error) throw new Error(error.message);
}

export async function verifyEmailOtp(email: string, token: string): Promise<void> {
  const normalized = normalizeEmail(email);
  if (!normalized) throw new Error('Enter a valid email address.');
  if (!token.trim()) throw new Error('Enter the code.');

  const { error } = await supabase.auth.verifyOtp({
    email: normalized,
    token: token.trim(),
    type: 'email_change',
  });
  if (error) throw new Error(error.message);
}
