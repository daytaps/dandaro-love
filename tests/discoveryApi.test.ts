jest.mock('../src/lib/supabase', () => ({
  supabase: { auth: { getSession: jest.fn() }, rpc: jest.fn() },
}));

import { supabase } from '../src/lib/supabase';
import {
  getDiscoveryCandidates,
  getGuestCandidates,
  getMyMatches,
  getPublicProfile,
  recordSwipe,
} from '../src/features/discovery/discoveryApi';

const auth = supabase.auth as unknown as { getSession: jest.Mock };
const rpc = supabase.rpc as unknown as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  auth.getSession.mockResolvedValue({
    data: { session: { user: { id: 'user-1' } } },
  });
});

test('maps candidate rows from the RPC', async () => {
  rpc.mockResolvedValue({ data: [{
    profile_id: 'p2', display_name: 'Ada', age: 30, city_name: 'Harare',
    photo_path: 'p2/1.jpg', bio: 'Hi', intention: 'long_term', gender: 'man',
  }], error: null });

  await expect(getDiscoveryCandidates()).resolves.toEqual([{
    profileId: 'p2', displayName: 'Ada', age: 30, cityName: 'Harare',
    photoPath: 'p2/1.jpg', bio: 'Hi', intention: 'long_term', gender: 'man',
  }]);
  expect(rpc).toHaveBeenCalledWith('get_discovery_candidates', { p_limit: 10 });
});

test('maps a mutual swipe result', async () => {
  rpc.mockResolvedValue({ data: { matched: true, match_id: 'm1', stale: false }, error: null });
  await expect(recordSwipe('p2', 'like')).resolves.toEqual({
    matched: true, matchId: 'm1', stale: false,
  });
  expect(rpc).toHaveBeenCalledWith('record_swipe', { p_target: 'p2', p_type: 'like' });
});

test('maps a stale swipe without throwing', async () => {
  rpc.mockResolvedValue({ data: { matched: false, match_id: null, stale: true }, error: null });
  await expect(recordSwipe('p2', 'like')).resolves.toEqual({
    matched: false, matchId: null, stale: true,
  });
});

test('maps matches', async () => {
  rpc.mockResolvedValue({ data: [{
    match_id: 'm1', conversation_id: 'c1', profile_id: 'p2', display_name: 'Ada',
    photo_path: 'p2/1.jpg', created_at: '2026-12-02T00:00:00Z',
    last_message_body: 'Hey', last_message_at: '2026-12-09T10:00:00Z',
    unread_count: 2,
  }], error: null });

  await expect(getMyMatches()).resolves.toEqual([{
    matchId: 'm1', conversationId: 'c1', profileId: 'p2', displayName: 'Ada',
    photoPath: 'p2/1.jpg', createdAt: '2026-12-02T00:00:00Z',
    lastMessageBody: 'Hey', lastMessageAt: '2026-12-09T10:00:00Z', unreadCount: 2,
  }]);
  expect(rpc).toHaveBeenCalledWith('get_my_matches');
});

test('public profile maps photo_paths and returns null when denied', async () => {
  rpc.mockResolvedValueOnce({ data: {
    profile_id: 'p2', display_name: 'Ada', age: 30, city_name: 'Harare',
    bio: null, intention: null, gender: 'man', photo_paths: ['p2/1.jpg'],
  }, error: null });
  await expect(getPublicProfile('p2')).resolves.toEqual({
    profileId: 'p2', displayName: 'Ada', age: 30, cityName: 'Harare',
    bio: null, intention: null, gender: 'man', photoPaths: ['p2/1.jpg'],
  });

  rpc.mockResolvedValueOnce({ data: null, error: null });
  await expect(getPublicProfile('p3')).resolves.toBeNull();
});

test('maps guest candidates without requiring a session', async () => {
  auth.getSession.mockClear();
  rpc.mockResolvedValue({
    data: [{ first_name: 'Ada', age: 30, city_name: 'Harare' }],
    error: null,
  });

  await expect(getGuestCandidates()).resolves.toEqual([
    { firstName: 'Ada', age: 30, cityName: 'Harare' },
  ]);
  expect(rpc).toHaveBeenCalledWith('get_guest_candidates', { p_limit: 20 });
  expect(auth.getSession).not.toHaveBeenCalled();
});
