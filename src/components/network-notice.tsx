import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { retryAll, useNetworkStatus } from '@/data/network-status';
import { useTheme } from '@/hooks/use-theme';

/** A strip along the top of the app while data can't be loaded, with Retry. */
export function NetworkNotice() {
  const { failing } = useNetworkStatus();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View role="status" aria-live="polite" pointerEvents="box-none" style={[styles.wrap, { top: insets.top + Spacing.two }]}>
      {failing && (
        <View style={[styles.bar, { backgroundColor: theme.text }]}>
          <ThemedText type="smallBold" style={[styles.text, { color: theme.background }]}>
            Can’t reach the server. Check your connection.
          </ThemedText>
          <PressScale
            accessibilityRole="button"
            onPress={retryAll}
            style={({ hovered }) => [styles.retry, { borderColor: theme.background }, hovered && { backgroundColor: 'rgba(127, 127, 127, 0.3)' }]}>
            <ThemedText type="smallBold" style={{ color: theme.background }}>
              Retry
            </ThemedText>
          </PressScale>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: Spacing.three },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
    paddingLeft: Spacing.three,
    paddingRight: Spacing.two,
    maxWidth: 560,
    width: '100%',
  },
  text: { flex: 1 },
  retry: { borderWidth: 1, paddingHorizontal: Spacing.three, paddingVertical: Spacing.one },
});
