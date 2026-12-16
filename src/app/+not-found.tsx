import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, Screen } from '@/components/basics';
import { ClubLogo } from '@/components/club-logo';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Type } from '@/constants/theme';
import { useSession } from '@/features/auth/session';

/** Any address the app doesn't have: say so plainly and offer the way home. */
export default function NotFound() {
  const session = useSession();
  const home = !session ? '/' : session.needsSetup ? '/setup' : (`/${session.role}` as const);
  return (
    <Screen narrow>
      <View style={styles.wrap}>
        <ClubLogo height={40} label="Swim lessons" />
        <ThemedText themeColor="textSecondary" style={styles.codeText}>
          Error 404
        </ThemedText>
        <ThemedText role="heading" aria-level={1} themeColor="tint" style={styles.heading}>
          This page isn’t here.
        </ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.center}>
          The link may be old or mistyped. Everything you need is a tap away.
        </ThemedText>
        <View style={styles.button}>
          <Button title={session ? 'Go to my home' : 'Sign in'} onPress={() => router.replace(home)} />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: Spacing.three, paddingTop: Spacing.five },
  codeText: { fontSize: 15, lineHeight: 20, fontWeight: 500, fontVariant: ['tabular-nums'] },
  heading: { ...Type.h1, textAlign: 'center' },
  center: { textAlign: 'center' },
  button: { alignSelf: 'stretch' },
});
