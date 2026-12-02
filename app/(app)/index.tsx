import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

export default function AppHome() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Discover</Text>
      <Text style={styles.subtitle}>Your matches will appear here.</Text>
      <Pressable style={styles.button} onPress={() => router.push('/profile')}>
        <Text style={styles.buttonText}>View profile</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { fontSize: 26, fontWeight: '800', color: '#0B4F4A' },
  subtitle: { marginTop: 8, color: '#555' },
  button: {
    marginTop: 24,
    backgroundColor: '#0E7C7B',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 24,
  },
  buttonText: { color: '#ffffff', fontWeight: '700', fontSize: 16 },
});
