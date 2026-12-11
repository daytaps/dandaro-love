import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { getMyMatches, type MatchSummary } from '../../src/features/discovery/discoveryApi';
import { getSignedPhotoUrl } from '../../src/features/profile/photoApi';

type MatchRow = MatchSummary & { photoUrl: string | null };

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return 'Now';
  if (minutes < 60) return `${minutes}m`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;

  return formatDate(iso);
}

export default function MatchesScreen() {
  const [matches, setMatches] = useState<MatchRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      const load = async () => {
        try {
          const rows = await getMyMatches();
          const withPhotos = await Promise.all(
            rows.map(async (row) => {
              if (!row.photoPath) return { ...row, photoUrl: null };
              try {
                const url = await getSignedPhotoUrl(row.photoPath);
                return { ...row, photoUrl: url || null };
              } catch {
                return { ...row, photoUrl: null };
              }
            })
          );
          if (!active) return;
          setError(null);
          setMatches(withPhotos);
        } catch (e) {
          if (!active) return;
          setError(e instanceof Error ? e.message : 'Something went wrong.');
        }
      };

      void load();

      return () => {
        active = false;
      };
    }, [])
  );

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
            <Text style={styles.preview} numberOfLines={1}>
              {item.lastMessageBody ?? 'Say hello.'}
            </Text>
          </View>
          <View style={styles.meta}>
            <Text style={styles.date}>{formatRelativeTime(item.lastMessageAt)}</Text>
            {item.unreadCount > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {item.unreadCount > 99 ? '99+' : String(item.unreadCount)}
                </Text>
              </View>
            ) : null}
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
  preview: { fontSize: 14, color: '#555', marginTop: 2 },
  meta: { marginLeft: 12, alignItems: 'flex-end' },
  date: { fontSize: 12, color: '#777' },
  badge: {
    marginTop: 4,
    minWidth: 22,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 11,
    backgroundColor: '#0E7C7B',
    alignItems: 'center',
  },
  badgeText: { color: '#ffffff', fontSize: 12, fontWeight: '700' },
  empty: { fontSize: 16, color: '#555', textAlign: 'center' },
  error: { color: '#b3261e', textAlign: 'center' },
});
