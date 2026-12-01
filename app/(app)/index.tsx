import { StyleSheet, Text, View } from 'react-native';

export default function AppHome() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Discover</Text>
      <Text style={styles.subtitle}>Your matches will appear here.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { fontSize: 26, fontWeight: '800', color: '#0B4F4A' },
  subtitle: { marginTop: 8, color: '#555' },
});
