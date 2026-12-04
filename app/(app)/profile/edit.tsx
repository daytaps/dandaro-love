import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Redirect, router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import {
  getMyProfile,
  updateProfile,
  type ProfileWithPhotos,
} from '../../../src/features/profile/profileApi';
import {
  deletePhoto,
  getSignedPhotoUrl,
  setMainPhoto,
  uploadPhoto,
} from '../../../src/features/profile/photoApi';
import {
  GENDERS,
  INTERESTED_IN,
  INTENTIONS,
  type Gender,
  type InterestedIn,
  type Intention,
} from '../../../src/features/profile/profileOptions';
import { listCities, type City } from '../../../src/features/discovery/citiesApi';
import type { PhotoRow } from '../../../src/types/db';

const MAX_PHOTOS = 6;

type Option = { value: string; label: string };

function OptionRow<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly Option[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.optionRow}>
        {options.map((option) => {
          const active = option.value === value;
          return (
            <Pressable
              key={option.value}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => onChange(option.value as T)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function ProfileEditScreen() {
  const [profile, setProfile] = useState<ProfileWithPhotos | null | undefined>(undefined);
  const [displayName, setDisplayName] = useState('');
  const [cityId, setCityId] = useState<string | null>(null);
  const [cityName, setCityName] = useState<string | null>(null);
  const [cities, setCities] = useState<City[]>([]);
  const [cityModalVisible, setCityModalVisible] = useState(false);
  const [citySearch, setCitySearch] = useState('');
  const [bio, setBio] = useState('');
  const [gender, setGender] = useState<Gender | null>(null);
  const [interestedIn, setInterestedIn] = useState<InterestedIn | null>(null);
  const [intention, setIntention] = useState<Intention | null>(null);
  const [photos, setPhotos] = useState<PhotoRow[]>([]);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyPhoto, setBusyPhoto] = useState(false);

  useEffect(() => {
    let active = true;

    getMyProfile()
      .then(async (data) => {
        if (!active) return;
        setProfile(data);

        if (data) {
          setDisplayName(data.display_name);
          setCityId(data.city_id);
          setCityName(data.city_name);
          setBio(data.bio ?? '');
          setGender(data.gender as Gender | null);
          setInterestedIn(data.interested_in as InterestedIn | null);
          setIntention(data.intention as Intention | null);
          setPhotos(data.photos);

          const entries = await Promise.all(
            data.photos.map(async (photo) => {
              const url = await getSignedPhotoUrl(photo.storage_path);
              return [photo.id, url] as const;
            })
          );
          if (active) setPhotoUrls(Object.fromEntries(entries));
        }
      })
      .catch((e) => {
        if (!active) return;
        setError(e instanceof Error ? e.message : 'Something went wrong.');
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  useEffect(() => {
    let active = true;

    listCities()
      .then((rows) => {
        if (active) setCities(rows);
      })
      .catch((e) => {
        if (!active) return;
        setError(e instanceof Error ? e.message : 'Something went wrong.');
      });

    return () => {
      active = false;
    };
  }, []);

  async function onSave() {
    setError(null);
    setSaving(true);
    try {
      await updateProfile({
        displayName: displayName.trim(),
        gender,
        interestedIn,
        intention,
        cityId,
        bio: bio.trim() || null,
      });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  }

  async function onAddPhoto() {
    setError(null);
    setBusyPhoto(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setError('Allow photo access to add pictures.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
      });
      if (result.canceled || !result.assets?.[0]) return;

      await uploadPhoto(result.assets[0].uri);
      setReloadKey((key) => key + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusyPhoto(false);
    }
  }

  async function onSetMain(photoId: string) {
    setError(null);
    setBusyPhoto(true);
    try {
      await setMainPhoto(photoId);
      setReloadKey((key) => key + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusyPhoto(false);
    }
  }

  function onRemovePhoto(photoId: string) {
    Alert.alert('Delete photo?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setError(null);
          setBusyPhoto(true);
          try {
            await deletePhoto(photoId);
            setReloadKey((key) => key + 1);
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Something went wrong.');
          } finally {
            setBusyPhoto(false);
          }
        },
      },
    ]);
  }

  const search = citySearch.trim().toLowerCase();
  const filteredCities = search
    ? cities.filter((city) => city.name.toLowerCase().includes(search))
    : cities;

  if (profile === null) {
    return <Redirect href="/onboarding" />;
  }

  if (profile === undefined) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Edit profile</Text>

      <Text style={styles.label}>Display name</Text>
      <TextInput
        style={styles.input}
        placeholder="Display name"
        value={displayName}
        onChangeText={setDisplayName}
      />

      <Text style={styles.label}>City</Text>
      <Pressable style={styles.input} onPress={() => setCityModalVisible(true)}>
        <Text style={cityName ? styles.cityValue : styles.cityPlaceholder}>
          {cityName ?? 'Choose a city'}
        </Text>
      </Pressable>

      <Text style={styles.label}>Bio</Text>
      <TextInput
        style={[styles.input, styles.bioInput]}
        placeholder="Bio"
        value={bio}
        onChangeText={setBio}
        multiline
        maxLength={500}
      />

      <OptionRow label="Gender" options={GENDERS} value={gender} onChange={setGender} />
      <OptionRow
        label="Interested in"
        options={INTERESTED_IN}
        value={interestedIn}
        onChange={setInterestedIn}
      />
      <OptionRow label="Looking for" options={INTENTIONS} value={intention} onChange={setIntention} />

      <Text style={styles.label}>Photos</Text>
      <Text style={styles.privacy}>
        Photos are visible only to signed-in members. You can delete any photo at any time.
      </Text>

      <View style={styles.photoGrid}>
        {photos.map((photo) => (
          <View key={photo.id} style={styles.photoCard}>
            {photoUrls[photo.id] ? (
              <Image source={{ uri: photoUrls[photo.id] }} style={styles.photo} />
            ) : (
              <View style={[styles.photo, styles.photoPlaceholder]} />
            )}
            <View style={styles.photoActions}>
              {photo.is_main ? (
                <Text style={styles.mainBadge}>Main</Text>
              ) : (
                <Pressable onPress={() => onSetMain(photo.id)} disabled={busyPhoto}>
                  <Text style={styles.photoAction}>Set main</Text>
                </Pressable>
              )}
              <Pressable onPress={() => onRemovePhoto(photo.id)} disabled={busyPhoto}>
                <Text style={[styles.photoAction, styles.remove]}>Remove</Text>
              </Pressable>
            </View>
          </View>
        ))}
      </View>

      {photos.length < MAX_PHOTOS ? (
        <Pressable style={styles.secondaryButton} onPress={onAddPhoto} disabled={busyPhoto}>
          <Text style={styles.secondaryButtonText}>Add photo</Text>
        </Pressable>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable style={styles.button} onPress={onSave} disabled={saving}>
        {saving ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.buttonText}>Save</Text>}
      </Pressable>

      <Modal
        visible={cityModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setCityModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Choose a city</Text>
            <TextInput
              style={styles.input}
              placeholder="Search cities"
              value={citySearch}
              onChangeText={setCitySearch}
            />
            <ScrollView style={styles.cityList}>
              {filteredCities.map((city) => (
                <Pressable
                  key={city.id}
                  style={styles.cityOption}
                  onPress={() => {
                    setCityId(city.id);
                    setCityName(city.name);
                    setCitySearch('');
                    setCityModalVisible(false);
                  }}
                >
                  <Text style={styles.cityOptionText}>{city.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Pressable style={styles.secondaryButton} onPress={() => setCityModalVisible(false)}>
              <Text style={styles.secondaryButtonText}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  container: { padding: 24, backgroundColor: '#ffffff', flexGrow: 1 },
  title: { fontSize: 24, fontWeight: '800', color: '#0B4F4A', marginBottom: 16 },
  field: { marginBottom: 16 },
  label: { fontSize: 14, fontWeight: '700', color: '#0B4F4A', marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderColor: '#cfd8d6',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 16,
    fontSize: 16,
  },
  cityValue: { fontSize: 16, color: '#333' },
  cityPlaceholder: { fontSize: 16, color: '#8a9492' },
  bioInput: { minHeight: 96, textAlignVertical: 'top' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 24,
    maxHeight: '80%',
  },
  modalTitle: { fontSize: 20, fontWeight: '800', color: '#0B4F4A', marginBottom: 16 },
  cityList: { flexShrink: 1, marginBottom: 16 },
  cityOption: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#eef2f1' },
  cityOptionText: { fontSize: 16, color: '#0B4F4A' },
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: '#cfd8d6',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chipActive: { backgroundColor: '#0E7C7B', borderColor: '#0E7C7B' },
  chipText: { color: '#0B4F4A' },
  chipTextActive: { color: '#ffffff', fontWeight: '700' },
  privacy: { fontSize: 13, color: '#555', marginBottom: 12 },
  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 16 },
  photoCard: { width: 100 },
  photo: { width: 100, height: 100, borderRadius: 10, backgroundColor: '#e6eeec' },
  photoPlaceholder: { borderWidth: 1, borderColor: '#cfd8d6' },
  photoActions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  photoAction: { fontSize: 12, color: '#0E7C7B', fontWeight: '600' },
  mainBadge: { fontSize: 12, color: '#0B4F4A', fontWeight: '700' },
  remove: { color: '#b3261e' },
  secondaryButton: {
    borderWidth: 1,
    borderColor: '#0E7C7B',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginBottom: 16,
  },
  secondaryButtonText: { color: '#0E7C7B', fontWeight: '700', fontSize: 16 },
  error: { color: '#b3261e', marginBottom: 12 },
  button: {
    backgroundColor: '#0E7C7B',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  buttonText: { color: '#ffffff', fontWeight: '700', fontSize: 16 },
});
