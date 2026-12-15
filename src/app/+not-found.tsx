import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, Screen } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';

/** Any address the app doesn't have: say so plainly and offer the way home. */
export default function NotFound() {
  const theme = useTheme();
  const session = useSession();
  const home = !session ? '/' : session.needsSetup ? '/setup' : (`/${session.role}` as const);
  return (
    <Screen narrow>
      <View style={styles.wrap}>
        <ThemedText style={styles.wordmark}>
          MIBC <ThemedText style={[styles.wordmark, { color: theme.link }]}>SWIM</ThemedText>
        </ThemedText>
        <View style={[styles.code, { backgroundColor: theme.tint }]}>
          <ThemedText style={[styles.codeText, { color: theme.onTint }]}>404</ThemedText>
        </View>
        <ThemedText role="heading" aria-level={1} style={styles.heading}>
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
  wordmark: { fontSize: 15, lineHeight: 20, fontWeight: 600, letterSpacing: 1.5, textAlign: 'center' },
  code: { paddingHorizontal: Spacing.four, paddingVertical: Spacing.two },
  codeText: { fontSize: 40, lineHeight: 46, fontWeight: 800, letterSpacing: 2 },
  heading: { fontSize: 32, lineHeight: 38, fontWeight: 700, letterSpacing: -0.5, textAlign: 'center' },
  center: { textAlign: 'center' },
  button: { alignSelf: 'stretch' },
});
