import { router, usePathname, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { ClubLogo } from '@/components/club-logo';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { Colors, font, Radius, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

/** The first page of each role: the section their sidebar opens on. */
const HOME = {
  family: { path: '/family', section: 'home', label: 'Overview' },
  instructor: { path: '/instructor', section: 'schedule', label: 'My schedule' },
  manager: { path: '/manager', section: 'requests', label: 'Waiting for review' },
} as const;

/** Go to the signed-in person's first page (Overview for families). */
export function goHome(role: keyof typeof HOME, pathname: string) {
  const home = HOME[role];
  if (pathname === home.path) router.setParams({ section: home.section });
  else router.navigate({ pathname: home.path, params: { section: home.section } } as Href);
}

/**
 * The club logo as a button that goes back to the first page. On every
 * signed-in page, for every kind of account, next to the page title.
 */
export function HomeLogo() {
  const session = useSession();
  const pathname = usePathname();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  if (!session || session.needsSetup) return null;
  const home = HOME[session.role];
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={`Mercer Island Beach Club. Go to ${home.label}`}
      scaleTo={0.97}
      hitSlop={6}
      onPress={() => goHome(session.role, pathname)}
      style={({ hovered }) => [styles.logo, hovered && { backgroundColor: theme.backgroundElement }]}>
      <ClubLogo height={width < 420 ? 18 : 24} align="flex-start" />
    </PressScale>
  );
}

/** Header title for every stack: the home logo, then the page's name. */
export function HeaderTitle({ children }: { children?: ReactNode }) {
  const c = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const { width } = useWindowDimensions();
  return (
    <View style={styles.row}>
      <HomeLogo />
      {/* On a narrow phone the logo and a long title won't both fit: the title gives way. */}
      <ThemedText
        role="heading"
        aria-level={1}
        numberOfLines={1}
        style={[styles.title, { color: c.tint, fontSize: width < 420 ? 15 : 17 }]}>
        {children}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexShrink: 1 },
  logo: { paddingHorizontal: Spacing.one, paddingVertical: Spacing.one, borderRadius: Radius.small },
  title: { ...font(800), flexShrink: 1 },
});
