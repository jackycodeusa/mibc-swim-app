import { StatusBar } from 'expo-status-bar';
import { DefaultTheme, router, Stack, ThemeProvider, usePathname, type Href, type Theme } from 'expo-router';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';

import { AuthWave } from '@/components/auth-wave';
import { DocumentTitle } from '@/components/document-title';
import { NetworkNotice } from '@/components/network-notice';
import { PageAccess } from '@/components/page-access';
import { useStackOptions } from '@/components/stack-options';
import { Colors, font, Scale, Spacing } from '@/constants/theme';
import { LoadingScreen } from '@/components/loading-screen';
import { SAMPLE_DATA_BLOCKED } from '@/data/api';
import { startRestore, useRestoring, useSession } from '@/features/auth/session';
import { currentScheme, useScheme } from '@/features/settings/appearance';
import { useTheme } from '@/hooks/use-theme';
import { initialAddress, landingFor, takeOpenedAddress } from '@/features/navigation/landing';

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
  usePageScheme();
  if (SAMPLE_DATA_BLOCKED) return <NotConnected />;
  return <App />;
}

/**
 * Web: the page behind the app matches it. In the same commit as the dark
 * colours, before they paint, so src/global.css stops darkening the page from
 * the server exactly when it's no longer needed.
 */
function usePageScheme() {
  const scheme = useScheme();
  useLayoutEffect(() => {
    if (Platform.OS !== 'web' || scheme !== currentScheme()) return;
    document.documentElement.dataset.theme = scheme;
    document.documentElement.dataset.ready = 'true';
  }, [scheme]);
}

/** A release build without the club's database keys: say so instead of showing made-up data. */
function NotConnected() {
  const c = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four, gap: Spacing.three, backgroundColor: c.page }}>
      <Text role="heading" aria-level={1} style={{ color: c.text, ...Scale.title, fontWeight: '700', textAlign: 'center' }}>
        MIBC Swim isn’t connected yet
      </Text>
      <Text style={{ color: c.text, ...Scale.body, textAlign: 'center', maxWidth: 420 }}>
        This version of the app was built without the club’s database, so it can’t show lessons. Please try again later.
      </Text>
    </View>
  );
}

function App() {
  const colorScheme = useScheme();
  const session = useSession();
  const restoring = useRestoring();
  const role = session?.needsSetup ? undefined : session?.role;

  // Remember me: sign back in from this device's saved sign-in. A reload or
  // deep link to a page their role may see stays there (e.g.
  // /family?section=book); anything else opens setup or their home.
  const opened = useRef(false);
  const address = useRef(initialAddress());
  // The loading screen stays up until that first move has arrived, so the
  // sign-in page or a 404 doesn't flash on a reload. `landing` is the path
  // being opened (null once there is nothing to wait for).
  const [landing, setLanding] = useState<string | null>();
  const pathname = usePathname();
  const trim = (path: string) => path.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  useEffect(() => startRestore(), []);
  useEffect(() => {
    if (restoring || opened.current) return;
    opened.current = true;
    setTimeout(() => {
      if (!session) return setLanding(null);
      takeOpenedAddress(); // Used here; a later sign-in on this tab opens the home page.
      const to = landingFor(address.current, session);
      router.replace(to as Href);
      setLanding(trim(to));
      // Never hold the cover for long, whatever happens.
      setTimeout(() => setLanding(null), 3000);
    }, 0);
  }, [restoring, session]);
  // Arrived: stop waiting, so later moves never bring the cover back.
  if (landing && trim(pathname) === landing) setLanding(null);
  const covered = restoring || landing === undefined || !!landing;
  const stackOptions = useStackOptions();
  return (
    <ThemeProvider value={navTheme(colorScheme)}>
      {/* The clock and battery stand out from the top bar. */}
      <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
      <PageAccess />
      <Stack screenOptions={stackOptions}>
        <Stack.Protected guard={!session}>
          <Stack.Screen name="index" options={{ title: 'MIBC Swim Lessons', headerShown: false }} />
          <Stack.Screen name="sign-up" options={{ title: 'Create your account' }} />
          <Stack.Screen name="forgot-password" options={{ title: 'Reset your password' }} />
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
        <Stack.Protected guard={!!role}>
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        </Stack.Protected>
        {/* Open to everyone, signed in or out. */}
        <Stack.Screen name="privacy" options={{ title: 'Privacy Policy' }} />
        <Stack.Screen name="health-data" options={{ title: 'Health Data Policy' }} />
        <Stack.Screen name="terms" options={{ title: 'Terms of Use' }} />
        <Stack.Screen name="accessibility" options={{ title: 'Accessibility' }} />
        <Stack.Screen name="+not-found" options={{ title: 'Page not found' }} />
      </Stack>
      <DocumentTitle />
      <NetworkNotice />
      <AuthWave />
      {covered && <LoadingScreen />}
    </ThemeProvider>
  );
}
