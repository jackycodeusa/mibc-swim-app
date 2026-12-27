import { Link, router, useNavigation, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import {
  CLUB_ADDRESS,
  CLUB_CONTACT_EMAIL,
  CLUB_NAME,
  CLUB_PHONE,
  CLUB_PHONE_TEL,
  contactMailto,
  POLICIES_APPROVED,
  POLICIES_UPDATED,
} from '@/constants/club';
import { BorderWidth, Radius, Scale, Spacing, Type } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useStatusColors, useTheme } from '@/hooks/use-theme';

/** A plain policy page: big heading, the draft notice (until the club approves it), then numbered sections. */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  const session = useSession();
  const badge = useStatusColors();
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
      <ThemedText role="heading" aria-level={2} themeColor="link" style={styles.title}>
        {title}
      </ThemedText>
      {!POLICIES_APPROVED && (
        <View style={[styles.draft, { borderColor: theme.backgroundSelected, backgroundColor: badge.pending.fill }]}>
          <ThemedText role="heading" aria-level={3} type="smallBold" style={{ color: badge.pending.text }}>
            Draft for the club to review
          </ThemedText>
          <ThemedText type="small">
            This is a plain-language starting point, not legal advice. The club is still reviewing it, and parts marked
            “to be confirmed by the club” may change.
          </ThemedText>
        </View>
      )}
      <ThemedText type="small" themeColor="textSecondary">
        Last updated: {POLICIES_UPDATED}
        {POLICIES_APPROVED ? '' : ' (draft)'}
      </ThemedText>
      {children}
      <ThemedText type="small" themeColor="textSecondary" style={styles.club}>
        {CLUB_NAME}, {CLUB_ADDRESS}. {CLUB_PHONE}
      </ThemedText>
      <LegalFooter />
    </Screen>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <ThemedText role="heading" aria-level={3} style={styles.sectionTitle}>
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

/**
 * How to reach the club, as a phrase that fits after a colon or starts a
 * sentence (`capital`): "email x or call (206) 232-3125", or "call the club at
 * (206) 232-3125" while there's no club email.
 */
export function ContactLink({ subject, capital }: { subject?: string; capital?: boolean }) {
  const theme = useTheme();
  const link = { color: theme.link, textDecorationLine: 'underline' } as const;
  const phone = (
    <Link href={CLUB_PHONE_TEL as Href} style={link}>
      {/* A no-break space, so the number never splits across two lines. */}
      {CLUB_PHONE.replace(' ', '\u00a0').replace('-', '\u2011')}
    </Link>
  );
  if (!CLUB_CONTACT_EMAIL) {
    return (
      <>
        {capital ? 'Call' : 'call'} the club at {phone}
      </>
    );
  }
  return (
    <>
      {capital ? 'Email' : 'email'}{' '}
      <Link href={contactMailto(subject) as Href} style={link}>
        {CLUB_CONTACT_EMAIL}
      </Link>{' '}
      or call {phone}
    </>
  );
}

/** "Privacy  Health data  Terms  Accessibility  Contact", small and quiet, for the bottom of the sign-in, sign-up and checkout screens (matches the sidebar footer). */
export function LegalFooter() {
  const links: { href: string; label: string }[] = [
    { href: '/privacy', label: 'Privacy' },
    { href: '/health-data', label: 'Health data' },
    { href: '/terms', label: 'Terms' },
    { href: '/accessibility', label: 'Accessibility' },
    { href: contactMailto('MIBC Swim question'), label: 'Contact' },
  ];
  return (
    <View role="navigation" aria-label="Policies and contact" style={styles.footer}>
      {links.map((l) => (
        <Link key={l.label} href={l.href as Href} style={styles.footerLink}>
          <ThemedText type="small" themeColor="textSecondary">
            {l.label}
          </ThemedText>
        </Link>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { ...Type.h1 },
  club: { marginTop: Spacing.four },
  draft: { borderWidth: BorderWidth, borderRadius: Radius.card, padding: Spacing.three, gap: Spacing.one },
  section: { gap: Spacing.two, marginTop: Spacing.two },
  sectionTitle: { ...Type.h2 },
  p: { ...Scale.body },
  item: { flexDirection: 'row', gap: Spacing.two, paddingLeft: Spacing.one },
  itemText: { flex: 1 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: Spacing.four, paddingVertical: Spacing.three },
  // Tall enough to tap on a phone.
  footerLink: { paddingVertical: Spacing.two },
});
