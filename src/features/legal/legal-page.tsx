import { Link, router, useNavigation, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { CLUB_CONTACT_EMAIL, contactMailto } from '@/constants/club';
import { Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';

/** A plain policy page: big heading, the draft notice, then numbered sections. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  const theme = useTheme();
  const session = useSession();
  // Opened from a link or a reload there is no back button, so always offer the way out:
  // back to the page they came from (sign-up, checkout…), or home when there's none.
  const home = !session ? '/' : session.needsSetup ? '/setup' : `/${session.role}`;
  // The hook, not router.canGoBack(): the imperative router doesn't exist yet
  // while the web server renders the page, and calling it there throws.
  const canBack = useNavigation().canGoBack();
  return (
    <Screen narrow>
      <Link href={home as Href} replace onPress={(e) => {
        if (!canBack) return;
        e.preventDefault();
        router.back();
      }}>
        <ThemedText type="small" style={{ color: theme.link }}>
          {canBack ? 'Back' : session ? 'Back home' : 'Back to sign in'}
        </ThemedText>
      </Link>
      <ThemedText role="heading" aria-level={1} style={styles.title}>
        {title}
      </ThemedText>
      <View style={[styles.draft, { borderColor: theme.tint, backgroundColor: theme.tintSoft }]}>
        <ThemedText role="heading" aria-level={2} type="smallBold" style={{ color: theme.tint }}>
          Draft for the club to review
        </ThemedText>
        <ThemedText type="small">
          This is a plain-language starting point, not legal advice. The club should check it (ideally with a lawyer),
          fill in the parts marked “to be confirmed by the club”, and replace the placeholder contact address{' '}
          {CLUB_CONTACT_EMAIL} before launch.
        </ThemedText>
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        Last updated: {updated}
      </ThemedText>
      {children}
      <LegalFooter />
    </Screen>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <ThemedText role="heading" aria-level={2} style={styles.sectionTitle}>
        {title}
      </ThemedText>
      {children}
    </View>
  );
}

export function P({ children }: { children: ReactNode }) {
  return <ThemedText style={styles.p}>{children}</ThemedText>;
}

/** A bulleted line, drawn with a short dash (no round bullets). */
export function Item({ children }: { children: ReactNode }) {
  return (
    <View style={styles.item}>
      <ThemedText style={styles.p} aria-hidden>
        –
      </ThemedText>
      <ThemedText style={[styles.p, styles.itemText]}>{children}</ThemedText>
    </View>
  );
}

/** The club contact address as a mail link. */
export function ContactLink({ subject }: { subject?: string }) {
  const theme = useTheme();
  return (
    <Link href={contactMailto(subject) as Href} style={{ color: theme.link, textDecorationLine: 'underline' }}>
      {CLUB_CONTACT_EMAIL}
    </Link>
  );
}

/** "Privacy | Terms | Contact", small, for the bottom of the sign-in, sign-up and checkout screens. */
export function LegalFooter() {
  const theme = useTheme();
  const link = { color: theme.link };
  const dot = (
    <ThemedText type="small" themeColor="textSecondary" aria-hidden>
      {'  |  '}
    </ThemedText>
  );
  return (
    <View role="navigation" aria-label="Policies and contact" style={styles.footer}>
      <Link href={'/privacy' as Href}>
        <ThemedText type="small" style={link}>
          Privacy
        </ThemedText>
      </Link>
      {dot}
      <Link href={'/health-data' as Href}>
        <ThemedText type="small" style={link}>
          Health Data
        </ThemedText>
      </Link>
      {dot}
      <Link href={'/terms' as Href}>
        <ThemedText type="small" style={link}>
          Terms
        </ThemedText>
      </Link>
      {dot}
      <Link href={contactMailto('MIBC Swim question') as Href}>
        <ThemedText type="small" style={link}>
          Contact
        </ThemedText>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 36, lineHeight: 42, fontWeight: 700, letterSpacing: -0.6 },
  draft: { borderWidth: 1, borderLeftWidth: 4, padding: Spacing.three, gap: Spacing.one },
  section: { gap: Spacing.two, marginTop: Spacing.two },
  sectionTitle: { fontSize: 20, lineHeight: 26, fontWeight: 700 },
  p: { fontSize: 16, lineHeight: 24 },
  item: { flexDirection: 'row', gap: Spacing.two, paddingLeft: Spacing.one },
  itemText: { flex: 1 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', paddingVertical: Spacing.three },
});
