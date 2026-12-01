import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { requestPhoneOtp } from '../../src/features/auth/authApi';
import { normalizeE164 } from '../../src/lib/phone';

export default function SignUpScreen() {
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSend() {
    setError(null);
    const normalized = normalizeE164(phone) ?? normalizeE164(phone, 'ZA');
    if (!normalized) {
      setError('Enter a valid phone number.');
      return;
    }
    setBusy(true);
    try {
      await requestPhoneOtp(normalized);
      router.push({ pathname: '/verify-phone', params: { phone: normalized, email } });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.brand}>Dandaro Love</Text>
      <Text style={styles.subtitle}>Sign up with your phone number and email.</Text>

      <TextInput
        style={styles.input}
        placeholder="Phone number (e.g. 082 123 4567)"
        keyboardType="phone-pad"
        autoCapitalize="none"
        value={phone}
        onChangeText={setPhone}
      />
      <TextInput
        style={styles.input}
        placeholder="Email address"
        keyboardType="email-address"
        autoCapitalize="none"
        value={email}
        onChangeText={setEmail}
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable style={styles.button} onPress={onSend} disabled={busy}>
        {busy ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.buttonText}>Send phone code</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#ffffff' },
  brand: { fontSize: 30, fontWeight: '800', color: '#0B4F4A', marginBottom: 8 },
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
