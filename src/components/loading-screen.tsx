import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { ClubLogo } from '@/components/club-logo';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Shown while the app checks for a saved sign-in: the club logo with a thin,
 * calm progress line under it.
 */
export function LoadingScreen() {
  const theme = useTheme();
  const wave = useSharedValue(0);
  useEffect(() => {
    wave.set(withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }), -1, true));
  }, [wave]);
  const waveStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (wave.get() - 0.5) * 80 }] }));
  return (
    <View style={[StyleSheet.absoluteFill, styles.fill, { backgroundColor: theme.page }]} role="status" aria-label="Loading">
      <ClubLogo height={48} label="Swim lessons" />
      <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
        <Animated.View style={[styles.wave, { backgroundColor: theme.tint }, waveStyle]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { alignItems: 'center', justifyContent: 'center', padding: Spacing.four, gap: Spacing.four },
  track: { width: 120, height: 2, alignItems: 'center', overflow: 'hidden', borderRadius: 1 },
  wave: { width: 40, height: 2, borderRadius: 1 },
});
