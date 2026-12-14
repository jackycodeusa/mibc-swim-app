import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { QuoteRotator } from '@/features/quotes/quote-rotator';
import { useTheme } from '@/hooks/use-theme';

/**
 * Shown while the app checks for a saved sign-in: the wordmark with a gentle
 * wave under it, and a rotating swim or science quote.
 */
export function LoadingScreen() {
  const theme = useTheme();
  const wave = useSharedValue(0);
  useEffect(() => {
    wave.set(withRepeat(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [wave]);
  const waveStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (wave.get() - 0.5) * 40 }, { scaleX: 0.8 + wave.get() * 0.4 }] }));
  return (
    <View style={[StyleSheet.absoluteFill, styles.fill, { backgroundColor: theme.page }]} accessibilityLabel="Loading">
      <ThemedText style={styles.wordmark}>
        MIBC <ThemedText style={[styles.wordmark, { color: theme.link }]}>SWIM</ThemedText>
      </ThemedText>
      <View style={styles.track}>
        <Animated.View style={[styles.wave, { backgroundColor: theme.tint }, waveStyle]} />
      </View>
      <View style={styles.quote}>
        <QuoteRotator />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { alignItems: 'center', justifyContent: 'center', padding: Spacing.four, gap: Spacing.four },
  wordmark: { fontSize: 22, lineHeight: 28, fontWeight: 700, letterSpacing: 2 },
  track: { width: 120, height: 6, alignItems: 'center', overflow: 'hidden' },
  wave: { width: 60, height: 6, borderRadius: 0 },
  quote: { maxWidth: 460, width: '100%' },
});
