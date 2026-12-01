import { Stack } from 'expo-router';
import { SessionProvider } from '../src/features/auth/SessionProvider';

export default function RootLayout() {
  return (
    <SessionProvider>
      <Stack screenOptions={{ headerShown: false }} />
    </SessionProvider>
  );
}
