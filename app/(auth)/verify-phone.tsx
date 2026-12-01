import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { verifyPhoneOtp } from '../../src/features/auth/authApi';

export default function VerifyPhoneScreen() {
  const params = useLocalSearchParams<{ phone?: string; email?: string }>();
  const phone = typeof params.phone === 'string' ? params.phone : '';
  const email = typeof params.email === 'string' ? params.email : '';

  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onVerify() {
    setError(null);
    setBusy(true);
    try {
      await verifyPhoneOtp(phone, code);
      router.push({ pathname: '/verify-email', params: { email } });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Enter the SMS code</Text>
      <Text style={styles.subtitle}>Sent to {phone}.</Text>

      <TextInput
        style={styles.input}
        placeholder="6-digit code"
        keyboardType="number-pad"
        value={code}
        onChangeText={setCode}
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable style={styles.button} onPress={onVerify} disabled={busy}>
        {busy ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.buttonText}>Verify phone</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#ffffff' },
  title: { fontSize: 24, fontWeight: '800', color: '#0B4F4A', marginBottom: 8 },
  subtitle: { fontSize: 15, color: '#555', marginBottom: 24 },
  input: {
    borderWidth: 1,
    borderColor: '#cfd8d6',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
    fontSize: 16,
  },
  error: { color: '#b3261e', marginBottom: 12 },
  button: { backgroundColor: '#0E7C7B', borderRadius: 10, paddingVertical: 14, alignItems: 'center' },
  buttonText: { color: '#ffffff', fontWeight: '700', fontSize: 16 },
});
