import { StatusBar } from 'expo-status-bar';
import { DefaultTheme, Stack, ThemeProvider, type Theme } from 'expo-router';
import { useColorScheme } from 'react-native';

import { AuthBubble } from '@/components/auth-bubble';
import { useStackOptions } from '@/components/stack-options';
import { Colors, font } from '@/constants/theme';
import { useSession } from '@/features/auth/session';

function navTheme(scheme: 'light' | 'dark'): Theme {
  const base = DefaultTheme;
  const c = Colors[scheme];
  const face = (w: 400 | 500 | 600 | 700) => font(w) as Theme['fonts']['regular'];
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: c.link,
      background: c.page,
      card: c.header,
      text: c.text,
      border: c.backgroundSelected,
    },
    fonts: { regular: face(400), medium: face(500), bold: face(700), heavy: face(700) },
  };
}

/**
 * Root navigation. Signed out, only the login screen is reachable. Signed in,
 * only the view for your role is reachable, so the member ID decides the view.
 * A brand-new account sees only first-time setup until they finish it; after
 * that, setup stays reachable from the profile menu to edit those details.
 */
export default function RootLayout() {
  const colorScheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const session = useSession();
  const role = session?.needsSetup ? undefined : session?.role;
  const stackOptions = useStackOptions();
  return (
    <ThemeProvider value={navTheme(colorScheme)}>
      {/* Dark clock and battery over the pale top bar. */}
      <StatusBar style="dark" />
      <Stack screenOptions={stackOptions}>
        <Stack.Protected guard={!session}>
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
        {/* After the role views, so signing in opens the role's home, not setup. */}
        <Stack.Protected guard={!!session}>
          <Stack.Screen
            name="setup"
            options={{ title: session?.needsSetup ? 'Welcome' : 'Your profile', headerBackVisible: !session?.needsSetup }}
          />
        </Stack.Protected>
      </Stack>
      <AuthBubble />
    </ThemeProvider>
  );
}
