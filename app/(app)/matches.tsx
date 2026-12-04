import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { getMyMatches, type MatchSummary } from '../../src/features/discovery/discoveryApi';
import { getSignedPhotoUrl } from '../../src/features/profile/photoApi';

type MatchRow = MatchSummary & { photoUrl: string | null };

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function MatchesScreen() {
  const [matches, setMatches] = useState<MatchRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    getMyMatches()
      .then(async (rows) => {
        const withPhotos = await Promise.all(
          rows.map(async (row) => {
            if (!row.photoPath) return { ...row, photoUrl: null };
            try {
              return { ...row, photoUrl: await getSignedPhotoUrl(row.photoPath) };
            } catch {
              return { ...row, photoUrl: null };
            }
          })
        );
        if (active) setMatches(withPhotos);
      })
      .catch((e) => {
        if (!active) return;
        setError(e instanceof Error ? e.message : 'Something went wrong.');
      });

    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
      </View>
    );
  }

  if (matches === null) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  if (matches.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.empty}>No matches yet.</Text>
      </View>
    );
  }

  return (
    <FlatList
      contentContainerStyle={styles.list}
      data={matches}
      keyExtractor={(item) => item.matchId}
      renderItem={({ item }) => (
        <Pressable style={styles.row} onPress={() => router.push(`/match/${item.matchId}`)}>
          {item.photoUrl ? (
            <Image source={{ uri: item.photoUrl }} style={styles.photo} />
          ) : (
            <View style={[styles.photo, styles.photoPlaceholder]} />
          )}
          <View style={styles.info}>
            <Text style={styles.name}>{item.displayName}</Text>
            <Text style={styles.date}>{formatDate(item.createdAt)}</Text>
          </View>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  list: { padding: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#eef2f1',
  },
  photo: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#e6eeec' },
  photoPlaceholder: { borderWidth: 1, borderColor: '#cfd8d6' },
  info: { marginLeft: 16, flex: 1 },
  name: { fontSize: 17, fontWeight: '700', color: '#0B4F4A' },
  date: { fontSize: 14, color: '#555', marginTop: 2 },
  empty: { fontSize: 16, color: '#555', textAlign: 'center' },
  error: { color: '#b3261e', textAlign: 'center' },
});
