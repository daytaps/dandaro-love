import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import {
  getMySettings,
  saveSettings,
  type DiscoverySettings,
} from '../../src/features/discovery/settingsApi';
import {
  AGE_MAX,
  AGE_MIN,
  DEFAULT_SETTINGS,
  DISTANCE_TIERS,
} from '../../src/features/discovery/discoveryOptions';
import { INTENTIONS, type Intention } from '../../src/features/profile/profileOptions';

const ANY_INTENTION = { value: null, label: 'Any intention' } as const;

export default function FiltersScreen() {
  const [settings, setSettings] = useState<DiscoverySettings | null>(null);
  const [minAge, setMinAge] = useState(String(DEFAULT_SETTINGS.minAge));
  const [maxAge, setMaxAge] = useState(String(DEFAULT_SETTINGS.maxAge));
  const [maxDistanceKm, setMaxDistanceKm] = useState<number | null>(
    DEFAULT_SETTINGS.maxDistanceKm
  );
  const [intention, setIntention] = useState<Intention | null>(null);
  const [discoverable, setDiscoverable] = useState<boolean>(DEFAULT_SETTINGS.discoverable);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;

    getMySettings()
      .then((data) => {
        if (!active) return;
        setSettings(data);
        setMinAge(String(data.minAge));
        setMaxAge(String(data.maxAge));
        setMaxDistanceKm(data.maxDistanceKm);
        setIntention(data.intention);
        setDiscoverable(data.discoverable);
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

    const min = Number(minAge);
    const max = Number(maxAge);

    if (
      !Number.isInteger(min) ||
      !Number.isInteger(max) ||
      min < AGE_MIN ||
      min > AGE_MAX ||
      max < AGE_MIN ||
      max > AGE_MAX
    ) {
      setError(`Age must be between ${AGE_MIN} and ${AGE_MAX}.`);
      return;
    }

    if (min > max) {
      setError('Minimum age cannot be greater than maximum age.');
      return;
    }

    const distanceValues: (number | null)[] = DISTANCE_TIERS.map((tier) => tier.value);
    if (!distanceValues.includes(maxDistanceKm)) {
      setError('Choose a valid distance.');
      return;
    }

    setSaving(true);
    try {
      await saveSettings({
        discoverable,
        minAge: min,
        maxAge: max,
        maxDistanceKm,
        intention,
      });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  }

  if (!settings) {
    return (
      <View style={styles.center}>
        {error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator />}
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Filters</Text>

      <Text style={styles.label}>Age range</Text>
      <View style={styles.ageRow}>
        <TextInput
          style={[styles.input, styles.ageInput]}
          placeholder="Min age"
          value={minAge}
          onChangeText={setMinAge}
          keyboardType="number-pad"
        />
        <TextInput
          style={[styles.input, styles.ageInput]}
          placeholder="Max age"
          value={maxAge}
          onChangeText={setMaxAge}
          keyboardType="number-pad"
        />
      </View>

      <Text style={styles.label}>Distance</Text>
      <View style={styles.optionRow}>
        {DISTANCE_TIERS.map((tier) => {
          const active = tier.value === maxDistanceKm;
          return (
            <Pressable
              key={tier.label}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setMaxDistanceKm(tier.value)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{tier.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>Intention</Text>
      <View style={styles.optionRow}>
        <Pressable
          style={[styles.chip, intention === null && styles.chipActive]}
          onPress={() => setIntention(null)}
        >
          <Text style={[styles.chipText, intention === null && styles.chipTextActive]}>
            {ANY_INTENTION.label}
          </Text>
        </Pressable>
        {INTENTIONS.map((option) => {
          const active = option.value === intention;
          return (
            <Pressable
              key={option.value}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setIntention(option.value)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.switchRow}>
        <Text style={styles.label}>Show me on Discover</Text>
        <Switch value={discoverable} onValueChange={setDiscoverable} />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable style={styles.button} onPress={onSave} disabled={saving}>
        {saving ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.buttonText}>Save</Text>}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  container: { padding: 24, backgroundColor: '#ffffff', flexGrow: 1 },
  title: { fontSize: 24, fontWeight: '800', color: '#0B4F4A', marginBottom: 16 },
  label: { fontSize: 14, fontWeight: '700', color: '#0B4F4A', marginBottom: 8 },
  ageRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  ageInput: { flex: 1 },
  input: {
    borderWidth: 1,
    borderColor: '#cfd8d6',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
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
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  error: { color: '#b3261e', marginBottom: 12 },
  button: {
    backgroundColor: '#0E7C7B',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  buttonText: { color: '#ffffff', fontWeight: '700', fontSize: 16 },
});
