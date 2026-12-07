import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Redirect, router } from 'expo-router';
import { getMyProfile, type ProfileWithPhotos } from '../../src/features/profile/profileApi';
import { getSignedPhotoUrl } from '../../src/features/profile/photoApi';

export default function ProfileScreen() {
  const [profile, setProfile] = useState<ProfileWithPhotos | null | undefined>(undefined);
  const [photo, setPhoto] = useState<{ path: string; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    getMyProfile()
      .then((data) => {
        if (active) setProfile(data);
      })
      .catch((e) => {
        if (!active) return;
        setError(e instanceof Error ? e.message : 'Something went wrong.');
      });

    return () => {
      active = false;
    };
  }, []);

  const main = profile?.photos.find((photo) => photo.is_main) ?? profile?.photos[0] ?? null;
  const mainPath = main?.storage_path ?? null;

  useEffect(() => {
    if (!mainPath) return;

    let active = true;
    getSignedPhotoUrl(mainPath)
      .then((url) => {
        if (active) setPhoto({ path: mainPath, url });
      })
      .catch(() => {
        if (active) setPhoto(null);
      });

    return () => {
      active = false;
    };
  }, [mainPath]);

  const photoUrl = mainPath && photo?.path === mainPath ? photo.url : null;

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
    return <Redirect href="/onboarding" />;
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {photoUrl ? <Image source={{ uri: photoUrl }} style={styles.photo} /> : null}
      <Text style={styles.name}>{profile.display_name}</Text>
      {profile.city_name ? <Text style={styles.meta}>{profile.city_name}</Text> : null}
      {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}

      <Pressable style={styles.button} onPress={() => router.push('/profile/edit')}>
        <Text style={styles.buttonText}>Edit profile</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  container: { padding: 24, backgroundColor: '#ffffff', flexGrow: 1 },
  photo: { width: '100%', aspectRatio: 1, borderRadius: 16, backgroundColor: '#e6eeec' },
  name: { fontSize: 26, fontWeight: '800', color: '#0B4F4A', marginTop: 16 },
  meta: { fontSize: 15, color: '#555', marginTop: 4 },
  bio: { fontSize: 16, color: '#333', marginTop: 12, lineHeight: 22 },
  error: { color: '#b3261e', textAlign: 'center' },
  button: {
    marginTop: 24,
    backgroundColor: '#0E7C7B',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  buttonText: { color: '#ffffff', fontWeight: '700', fontSize: 16 },
});
