import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useColorScheme } from 'react-native';

import { useSession } from '@/features/auth/session';

/**
 * Root navigation. Signed out, only the login screen is reachable. Signed in,
 * only the view for your role is reachable, so the member ID decides the view.
 */
export default function RootLayout() {
  const colorScheme = useColorScheme();
  const role = useSession()?.role;
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <Stack>
        <Stack.Protected guard={!role}>
          <Stack.Screen name="index" options={{ title: 'MIBC Swim Lessons' }} />
        </Stack.Protected>
        <Stack.Protected guard={role === 'family'}>
          <Stack.Screen name="family" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={role === 'instructor'}>
          <Stack.Screen name="instructor" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={role === 'manager'}>
          <Stack.Screen name="manager" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}
