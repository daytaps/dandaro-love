import { supabase } from '../../lib/supabase';
import type { Gender, Intention } from '../profile/profileOptions';

export type CandidateCard = {
  profileId: string;
  displayName: string;
  age: number;
  cityName: string;
  photoPath: string;
  bio: string | null;
  intention: Intention | null;
  gender: Gender | null;
};

export type SwipeResult = {
  matched: boolean;
  matchId: string | null;
  stale: boolean;
};

export type MatchSummary = {
  matchId: string;
  conversationId: string;
  profileId: string;
  displayName: string;
  photoPath: string | null;
  createdAt: string;
  lastMessageBody: string | null;
  lastMessageAt: string;
  unreadCount: number;
};

export type PublicProfile = {
  profileId: string;
  displayName: string;
  age: number;
  cityName: string;
  bio: string | null;
  intention: Intention | null;
  gender: Gender | null;
  photoPaths: string[];
};

export type GuestCandidate = {
  firstName: string;
  age: number;
  cityName: string;
};

type SwipeType = 'like' | 'pass';

type SwipeRpc = {
  matched: boolean;
  match_id: string | null;
  stale?: boolean;
};

type PublicProfileRpc = {
  profile_id: string;
  display_name: string;
  age: number;
  city_name: string;
  bio: string | null;
  intention: string | null;
  gender: string | null;
  photo_paths: string[];
};

async function requireSession(): Promise<void> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error(error.message);

  if (!data.session?.user) throw new Error('You must be signed in.');
}

export async function getGuestCandidates(limit = 20): Promise<GuestCandidate[]> {
  const { data, error } = await supabase.rpc('get_guest_candidates', {
    p_limit: limit,
  });

  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => ({
    firstName: row.first_name,
    age: row.age,
    cityName: row.city_name,
  }));
}

export async function getDiscoveryCandidates(limit = 10): Promise<CandidateCard[]> {
  await requireSession();

  const { data, error } = await supabase.rpc('get_discovery_candidates', {
    p_limit: limit,
  });

  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => ({
    profileId: row.profile_id,
    displayName: row.display_name,
    age: row.age,
    cityName: row.city_name,
    photoPath: row.photo_path,
    bio: row.bio,
    intention: row.intention as Intention | null,
    gender: row.gender as Gender | null,
  }));
}

export async function recordSwipe(targetId: string, type: SwipeType): Promise<SwipeResult> {
  await requireSession();

  const { data, error } = await supabase.rpc('record_swipe', {
    p_target: targetId,
    p_type: type,
  });

  if (error) throw new Error(error.message);

  const result = (data ?? {}) as unknown as SwipeRpc;

  return {
    matched: result.matched,
    matchId: result.match_id ?? null,
    stale: result.stale ?? false,
  };
}

export async function getMyMatches(): Promise<MatchSummary[]> {
  await requireSession();

  const { data, error } = await supabase.rpc('get_my_matches');

  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => ({
    matchId: row.match_id,
    conversationId: row.conversation_id,
    profileId: row.profile_id,
    displayName: row.display_name,
    photoPath: row.photo_path,
    createdAt: row.created_at,
    lastMessageBody: row.last_message_body,
    lastMessageAt: row.last_message_at,
    unreadCount: row.unread_count,
  }));
}

export async function getPublicProfile(profileId: string): Promise<PublicProfile | null> {
  await requireSession();

  const { data, error } = await supabase.rpc('get_public_profile', {
    p_profile_id: profileId,
  });

  if (error) throw new Error(error.message);
  if (data === null) return null;

  const profile = data as unknown as PublicProfileRpc;

  return {
    profileId: profile.profile_id,
    displayName: profile.display_name,
    age: profile.age,
    cityName: profile.city_name,
    bio: profile.bio,
    intention: profile.intention as Intention | null,
    gender: profile.gender as Gender | null,
    photoPaths: profile.photo_paths,
  };
}
