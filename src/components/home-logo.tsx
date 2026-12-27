import { usePathname } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { ClubLogo } from '@/components/club-logo';
import { PressScale } from '@/components/motion';
import { useSidebarShowsLogo } from '@/components/sidebar';
import { ThemedText } from '@/components/themed-text';
import { font, Radius, Scale, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { openSection } from '@/features/navigation/go';
import { useTheme } from '@/hooks/use-theme';

/** The first page of each role: the defaultSection in src/app/<role>/_layout.tsx. */
const HOME = {
  family: { path: '/family', section: 'home', label: 'Overview' },
  instructor: { path: '/instructor', section: 'schedule', label: 'My schedule' },
  manager: { path: '/manager', section: 'requests', label: 'Waiting for review' },
} as const;

/** Go to the signed-in person's first page (Overview for families). */
export function goHome(role: keyof typeof HOME, pathname: string) {
  const home = HOME[role];
  // Same as the sidebar: goes back to the home screen already open underneath
  // (closing any page or pop-up on top) instead of stacking a second one.
  openSection(home.path, home.section, pathname);
}

/**
 * The club logo as a button that goes back to the first page. On every
 * signed-in page, for every kind of account, next to the page title. Left out
 * while the sidebar beside it is showing the same logo.
 */
export function HomeLogo() {
  const session = useSession();
  const pathname = usePathname();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const sidebarHasLogo = useSidebarShowsLogo();
  if (!session || session.needsSetup || sidebarHasLogo) return null;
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

/** What a phone's header needs beside the title: the menu or back button, the bell and the account picture. */
const HEADER_ROOM = 142;

/** Header title for every stack: the home logo, then the page's name. */
export function HeaderTitle({ children }: { children?: ReactNode }) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const signedIn = !!useSession();
  return (
    <View style={[styles.row, signedIn && width < 600 && { maxWidth: width - HEADER_ROOM }]}>
      <HomeLogo />
      {/* On a narrow phone the logo and a long title won't both fit: the title gives way. */}
      <ThemedText
        role="heading"
        aria-level={1}
        numberOfLines={1}
        style={[styles.title, signedIn && width < 420 ? Scale.small : Scale.body, { color: theme.text }]}>
        {children}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexShrink: 1 },
  logo: { paddingHorizontal: Spacing.one, paddingVertical: Spacing.one, borderRadius: Radius.small },
  title: { ...font(600), flexShrink: 1 },
});
