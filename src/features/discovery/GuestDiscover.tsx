import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { getGuestCandidates, type GuestCandidate } from './discoveryApi';

export function GuestDiscover() {
  const [cards, setCards] = useState<GuestCandidate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;

    getGuestCandidates()
      .then((rows) => {
        if (active) setCards(rows);
      })
      .catch((e) => {
        if (!active) return;
        setError(e instanceof Error ? e.message : 'Something went wrong.');
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Discover</Text>
        <Pressable onPress={() => router.push('/sign-up')}>
          <Text style={styles.signUpLink}>Sign up</Text>
        </Pressable>
      </View>

      {error ? (
        <View style={styles.center}>
          <Text style={styles.error}>{error}</Text>
          <Pressable
            style={styles.primaryButton}
            onPress={() => {
              setCards(null);
              setError(null);
              setReloadKey((key) => key + 1);
            }}
          >
            <Text style={styles.primaryButtonText}>Retry</Text>
          </Pressable>
        </View>
      ) : cards === null ? (
        <View style={styles.center}>
          <ActivityIndicator />
        </View>
      ) : (
        <FlatList
          data={cards}
          keyExtractor={(item, index) => `${item.firstName}-${index}`}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <Text style={styles.empty}>No profiles to show yet.</Text>
          }
          renderItem={({ item }) => (
            <Pressable style={styles.card} onPress={() => router.push('/sign-up')}>
              <View style={styles.silhouette} />
              <View style={styles.info}>
                <Text style={styles.name}>{`${item.firstName}, ${item.age}`}</Text>
                <Text style={styles.meta}>{item.cityName}</Text>
              </View>
            </Pressable>
          )}
        />
      )}

      <Pressable style={styles.cta} onPress={() => router.push('/sign-up')}>
        <Text style={styles.ctaText}>Sign up to like and match.</Text>
      </Pressable>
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
  signUpLink: { fontSize: 15, fontWeight: '700', color: '#0E7C7B' },
  list: { paddingBottom: 16, gap: 12 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    backgroundColor: '#f4f8f7',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#e6eeec',
    padding: 12,
    gap: 12,
  },
  silhouette: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#d6e2df',
  },
  info: { flex: 1 },
  name: { fontSize: 18, fontWeight: '800', color: '#0B4F4A' },
  meta: { fontSize: 15, color: '#555', marginTop: 2 },
  empty: { fontSize: 16, color: '#555', textAlign: 'center', marginTop: 24 },
  error: { color: '#b3261e', textAlign: 'center' },
  primaryButton: {
    marginTop: 20,
    backgroundColor: '#0E7C7B',
    borderRadius: 10,
    paddingVertical: 14,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  primaryButtonText: { color: '#ffffff', fontWeight: '700', fontSize: 16 },
  cta: {
    marginTop: 12,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: '#0E7C7B',
  },
  ctaText: { color: '#ffffff', fontWeight: '700', fontSize: 16 },
});
