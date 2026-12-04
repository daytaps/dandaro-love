import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import {
  getPublicProfile,
  type PublicProfile,
} from '../../../src/features/discovery/discoveryApi';
import { getSignedPhotoUrl } from '../../../src/features/profile/photoApi';
import { INTENTIONS } from '../../../src/features/profile/profileOptions';

function intentionLabel(intention: PublicProfile['intention']): string | null {
  if (!intention) return null;
  return INTENTIONS.find((option) => option.value === intention)?.label ?? null;
}

export default function PublicProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [profile, setProfile] = useState<PublicProfile | null | undefined>(undefined);
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;

    let active = true;

    getPublicProfile(id)
      .then(async (data) => {
        if (!active) return;
        setProfile(data);
        if (!data) return;

        const urls = await Promise.all(
          data.photoPaths.map(async (path) => {
            try {
              return await getSignedPhotoUrl(path);
            } catch {
              return null;
            }
          })
        );
        if (active) setPhotoUrls(urls.filter((url): url is string => url !== null));
      })
      .catch((e) => {
        if (!active) return;
        setError(e instanceof Error ? e.message : 'Something went wrong.');
      });

    return () => {
      active = false;
    };
  }, [id]);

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

  if (profile === null) {
    return (
      <View style={styles.center}>
        <Text style={styles.unavailable}>This profile is no longer available.</Text>
      </View>
    );
  }

  const intention = intentionLabel(profile.intention);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {photoUrls.map((url) => (
        <Image key={url} source={{ uri: url }} style={styles.photo} />
      ))}
      <Text style={styles.name}>{profile.displayName}</Text>
      <Text style={styles.meta}>
        {profile.age} · {profile.cityName}
      </Text>
      {intention ? <Text style={styles.meta}>{intention}</Text> : null}
      {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  container: { padding: 24, backgroundColor: '#ffffff', flexGrow: 1 },
  photo: { width: '100%', aspectRatio: 1, borderRadius: 16, backgroundColor: '#e6eeec', marginBottom: 12 },
  name: { fontSize: 26, fontWeight: '800', color: '#0B4F4A', marginTop: 4 },
  meta: { fontSize: 15, color: '#555', marginTop: 4 },
  bio: { fontSize: 16, color: '#333', marginTop: 12, lineHeight: 22 },
  unavailable: { fontSize: 16, color: '#555', textAlign: 'center' },
  error: { color: '#b3261e', textAlign: 'center' },
});
