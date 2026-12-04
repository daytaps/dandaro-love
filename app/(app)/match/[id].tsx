import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

export default function MatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  return (
    <View style={styles.container} testID={id ? `match-${id}` : 'match'}>
      <Text style={styles.message}>Chat with your match is coming soon.</Text>
      <Pressable style={styles.button} onPress={() => router.back()} accessibilityRole="button">
        <Text style={styles.buttonText}>Back to matches</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  message: { fontSize: 16, color: '#555', textAlign: 'center' },
  button: {
    marginTop: 24,
    backgroundColor: '#0E7C7B',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 24,
  },
  buttonText: { color: '#ffffff', fontWeight: '700', fontSize: 16 },
});
