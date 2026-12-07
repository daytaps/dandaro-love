import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import {
  getDiscoveryCandidates,
  recordSwipe,
  type CandidateCard,
} from '../../src/features/discovery/discoveryApi';
import { SwipeCard } from '../../src/features/discovery/SwipeCard';
import { GuestDiscover } from '../../src/features/discovery/GuestDiscover';
import { useSession } from '../../src/features/auth/useSession';
import { getMyProfile, type ProfileWithPhotos } from '../../src/features/profile/profileApi';
import { getSignedPhotoUrl } from '../../src/features/profile/photoApi';
import { INTENTIONS } from '../../src/features/profile/profileOptions';

function isProfileComplete(
  profile: ProfileWithPhotos | null
): profile is ProfileWithPhotos {
  return (
    profile !== null &&
    profile.city_id != null &&
    profile.gender != null &&
    profile.interested_in != null &&
    Array.isArray(profile.photos)
  );
}

function intentionLabel(intention: CandidateCard['intention']): string | null {
  if (!intention) return null;
  return INTENTIONS.find((option) => option.value === intention)?.label ?? null;
}

export default function DiscoverScreen() {
  const { session } = useSession();

  if (session === null) {
    return <GuestDiscover />;
  }

  return <SignedInDiscover />;
}

function SignedInDiscover() {
  const [profile, setProfile] = useState<ProfileWithPhotos | null | undefined>(undefined);
  const [deck, setDeck] = useState<CandidateCard[] | null>(null);
  const [photo, setPhoto] = useState<{ photoPath: string; url: string } | null>(null);
  const [matchId, setMatchId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [swipeError, setSwipeError] = useState<string | null>(null);
  const reloadedRef = useRef(false);
  const inFlightRef = useRef(false);

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const data = await getMyProfile();
        if (!active) return;
        setProfile(data);
        if (!isProfileComplete(data)) return;

        const rows = await getDiscoveryCandidates(10);
        if (!active) return;
        setDeck(rows);
      } catch (e) {
        if (!active) return;
        setError(e instanceof Error ? e.message : 'Something went wrong.');
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (profile === undefined) return;
    if (!isProfileComplete(profile)) return;
    if (deck === null || deck.length > 0) return;
    if (reloadedRef.current) return;

    reloadedRef.current = true;
    let active = true;

    getDiscoveryCandidates(10)
      .then((rows) => {
        if (active) setDeck(rows);
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : 'Something went wrong.');
      });

    return () => {
      active = false;
    };
  }, [profile, deck]);

  const current = deck && deck.length > 0 ? deck[0] : null;

  useEffect(() => {
    if (!current) return;

    let active = true;

    getSignedPhotoUrl(current.photoPath)
      .then((url) => {
        if (active) setPhoto({ photoPath: current.photoPath, url });
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [current]);

  const photoUrl =
    current && photo && photo.photoPath === current.photoPath ? photo.url : null;

  async function handleSwipe(type: 'like' | 'pass') {
    if (inFlightRef.current) return;

    const card = deck && deck.length > 0 ? deck[0] : null;
    if (!card) return;

    inFlightRef.current = true;
    setSwipeError(null);

    try {
      const result = await recordSwipe(card.profileId, type);
      setDeck((prev) => (prev && prev.length > 0 ? prev.slice(1) : prev));

      if (!result.stale && result.matched && result.matchId) {
        setMatchId(result.matchId);
      }
    } catch (e) {
      setSwipeError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      inFlightRef.current = false;
    }
  }

  const matchModal = (
    <Modal
      visible={matchId !== null}
      transparent
      animationType="fade"
      onRequestClose={() => setMatchId(null)}
    >
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>It&apos;s a match</Text>
          <Pressable style={styles.primaryButton} onPress={() => setMatchId(null)}>
            <Text style={styles.primaryButtonText}>Keep swiping</Text>
          </Pressable>
          <Pressable
            style={styles.secondaryButton}
            onPress={() => {
              const id = matchId;
              setMatchId(null);
              if (id) router.push(`/match/${id}`);
            }}
          >
            <Text style={styles.secondaryButtonText}>Send message</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
      </View>
    );
  }

  if (profile === undefined) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  if (!isProfileComplete(profile)) {
    return (
      <View style={styles.center}>
        <Text style={styles.prompt}>Finish your profile to start discovering.</Text>
        <Pressable style={styles.primaryButton} onPress={() => router.push('/profile/edit')}>
          <Text style={styles.primaryButtonText}>Finish profile</Text>
        </Pressable>
      </View>
    );
  }

  if (deck === null) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  if (deck.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.empty}>No more profiles nearby.</Text>
        <Pressable style={styles.primaryButton} onPress={() => router.push('/filters')}>
          <Text style={styles.primaryButtonText}>Expand filters</Text>
        </Pressable>
        {matchModal}
      </View>
    );
  }

  const intention = current ? intentionLabel(current.intention) : null;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Discover</Text>
        <Pressable onPress={() => router.push('/filters')}>
          <Text style={styles.filtersLink}>Filters</Text>
        </Pressable>
      </View>

      {current ? (
        <SwipeCard
          onSwipeLeft={() => handleSwipe('pass')}
          onSwipeRight={() => handleSwipe('like')}
        >
          <Pressable
            style={styles.card}
            onPress={() => router.push(`/user/${current.profileId}`)}
          >
            {photoUrl ? (
              <Image source={{ uri: photoUrl }} style={styles.photo} />
            ) : (
              <View style={[styles.photo, styles.photoPlaceholder]} />
            )}
            <View style={styles.info}>
              <Text style={styles.name}>{`${current.displayName}, ${current.age}`}</Text>
              <Text style={styles.meta}>{current.cityName}</Text>
              {intention ? <Text style={styles.meta}>{intention}</Text> : null}
            </View>
          </Pressable>
        </SwipeCard>
      ) : null}

      <View style={styles.actions}>
        <Pressable style={styles.passButton} onPress={() => handleSwipe('pass')}>
          <Text style={styles.passText}>Pass</Text>
        </Pressable>
        <Pressable style={styles.likeButton} onPress={() => handleSwipe('like')}>
          <Text style={styles.likeText}>Like</Text>
        </Pressable>
      </View>

      {swipeError ? <Text style={styles.inlineError}>{swipeError}</Text> : null}

      {matchModal}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  container: { flex: 1, padding: 16, backgroundColor: '#ffffff' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  title: { fontSize: 26, fontWeight: '800', color: '#0B4F4A' },
  filtersLink: { fontSize: 15, fontWeight: '700', color: '#0E7C7B' },
  card: {
    borderRadius: 16,
    backgroundColor: '#f4f8f7',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#e6eeec',
  },
  photo: { width: '100%', aspectRatio: 3 / 4, backgroundColor: '#e6eeec' },
  photoPlaceholder: { borderBottomWidth: 1, borderBottomColor: '#cfd8d6' },
  info: { padding: 16 },
  name: { fontSize: 24, fontWeight: '800', color: '#0B4F4A' },
  meta: { fontSize: 15, color: '#555', marginTop: 4 },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 24,
    gap: 16,
  },
  passButton: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#0E7C7B',
  },
  passText: { color: '#0E7C7B', fontWeight: '700', fontSize: 16 },
  likeButton: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: '#0E7C7B',
  },
  likeText: { color: '#ffffff', fontWeight: '700', fontSize: 16 },
  prompt: { fontSize: 16, color: '#555', textAlign: 'center' },
  empty: { fontSize: 16, color: '#555', textAlign: 'center' },
  error: { color: '#b3261e', textAlign: 'center' },
  inlineError: { color: '#b3261e', textAlign: 'center', marginTop: 12 },
  primaryButton: {
    marginTop: 20,
    backgroundColor: '#0E7C7B',
    borderRadius: 10,
    paddingVertical: 14,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  primaryButtonText: { color: '#ffffff', fontWeight: '700', fontSize: 16 },
  modalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 16,
    backgroundColor: '#ffffff',
    padding: 24,
    alignItems: 'center',
  },
  modalTitle: { fontSize: 24, fontWeight: '800', color: '#0B4F4A' },
  secondaryButton: {
    marginTop: 12,
    paddingVertical: 14,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  secondaryButtonText: { color: '#0E7C7B', fontWeight: '700', fontSize: 16 },
});
