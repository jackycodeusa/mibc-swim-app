import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { StatusBar } from 'expo-status-bar';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type Theme } from 'expo-router';
import { Platform, useColorScheme } from 'react-native';

import { useStackOptions } from '@/components/stack-options';
import { Colors, font } from '@/constants/theme';
import { useSession } from '@/features/auth/session';

function navTheme(scheme: 'light' | 'dark'): Theme {
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const c = Colors[scheme];
  const face = (w: 400 | 500 | 600 | 700) => font(w) as Theme['fonts']['regular'];
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: c.tint,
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
 */
export default function RootLayout() {
  const colorScheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const role = useSession()?.role;
  const stackOptions = useStackOptions();
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });

  // On iPhone, wait for the font so text doesn't jump. On web the browser swaps it in.
  if (!fontsLoaded && !fontError && Platform.OS !== 'web') return null;

  return (
    <ThemeProvider value={navTheme(colorScheme)}>
      {/* White clock and battery over the black top bar. */}
      <StatusBar style="light" />
      <Stack screenOptions={stackOptions}>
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
