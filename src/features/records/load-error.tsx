import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, CardShadow, Radius, Spacing } from '@/constants/theme';
import { retryAll } from '@/data/network-status';
import { useTheme } from '@/hooks/use-theme';

/**
 * Setup notes meant for developers (which SQL file to run, the SQL Editor,
 * a missing table) never reach club staff: they go to the console, and the
 * screen gets a plain sentence instead.
 */
const DEV_HINT = /supabase|sql|schema|database needs an update|could not find the (table|function)|does not exist|PGRST|deploy/i;

/** A message that is safe to show anyone: the original if it is plain, a generic one if it is a developer note. */
export function plainError(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (!message || DEV_HINT.test(message)) {
    if (message) console.warn(`[setup] ${message}`);
    return fallback;
  }
  return message;
}

/** The data layer's "this part isn't available right now" message, for a feature the database doesn't have yet. */
export function isUnavailable(message?: string) {
  return !!message && /isn['’]t available right now/i.test(message);
}

/** True when the message is a developer setup note rather than something a person can act on. */
export function isDevHint(message?: string) {
  return !!message && DEV_HINT.test(message);
}

/**
 * A load that failed: what went wrong in plain words and a Try again button
 * (which reloads every screen's data). Developer details go to the console.
 */
export function LoadError({ what, error }: { what: string; error: unknown }) {
  const theme = useTheme();
  const message = plainError(error, '');
  // The heading already says it couldn't load, so the generic "isn't available right now" only needs its advice.
  const detail = isUnavailable(message) ? 'Try again later, or contact the club.' : message;
  return (
    <View
      role="alert"
      style={[styles.box, { borderColor: theme.backgroundSelected, backgroundColor: theme.background, boxShadow: CardShadow }]}>
      <ThemedText type="smallBold">{`${what} couldn’t load.`}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {detail || 'Check your connection.'}
      </ThemedText>
      <View style={styles.button}>
        <Button title="Try again" variant="secondary" onPress={retryAll} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: BorderWidth, borderRadius: Radius.card, padding: Spacing.four, gap: Spacing.two },
  button: { alignSelf: 'flex-start' },
});
