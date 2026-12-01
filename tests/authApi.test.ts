jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: {
      signInWithOtp: jest.fn(),
      verifyOtp: jest.fn(),
      updateUser: jest.fn(),
      getSession: jest.fn(),
    },
  },
}));

import { supabase } from '../src/lib/supabase';
import {
  requestPhoneOtp,
  verifyPhoneOtp,
  requestEmailOtp,
  verifyEmailOtp,
} from '../src/features/auth/authApi';

const auth = supabase.auth as unknown as {
  signInWithOtp: jest.Mock;
  verifyOtp: jest.Mock;
  updateUser: jest.Mock;
  getSession: jest.Mock;
};

beforeEach(() => {
  jest.clearAllMocks();
});

test('empty phone is rejected without calling the API', async () => {
  await expect(requestPhoneOtp('')).rejects.toThrow();
  expect(auth.signInWithOtp).not.toHaveBeenCalled();
});

test('invalid email is rejected without calling updateUser', async () => {
  await expect(requestEmailOtp('not-an-email')).rejects.toThrow();
  expect(auth.updateUser).not.toHaveBeenCalled();
});

test('rejected SMS code throws (no silent success)', async () => {
  auth.verifyOtp.mockResolvedValue({ error: { message: 'invalid' } });
  await expect(verifyPhoneOtp('+27821234567', '000000')).rejects.toThrow();
});

test('rejected email code throws', async () => {
  auth.verifyOtp.mockResolvedValue({ error: { message: 'invalid' } });
  await expect(verifyEmailOtp('a@b.com', '000000')).rejects.toThrow();
});

test('email cannot be requested without a verified phone session', async () => {
  auth.getSession.mockResolvedValue({ data: { session: null } });
  await expect(requestEmailOtp('a@b.com')).rejects.toThrow();
  expect(auth.updateUser).not.toHaveBeenCalled();
});
