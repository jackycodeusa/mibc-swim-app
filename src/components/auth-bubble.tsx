import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Animated, {
  FadeIn,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { FloatingShadow, Radius, Spacing } from '@/constants/theme';
import { useAuthBubble, type AuthBubble as Bubble } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';

/**
 * A bubble that pops up in the middle of the screen while signing in or out:
 * a spinner with "Signing in…", then a check that bounces in with "Welcome,
 * Pat" (or "Signed out"), then it floats away.
 */
export function AuthBubble() {
  const live = useAuthBubble();
  const theme = useTheme();
  // Keep showing the last bubble while it fades away. (Exit animations that
  // remove views crash on web, so the fade is driven by hand.)
  const [bubble, setBubble] = useState<Bubble | null>(live);
  if (live && live !== bubble) setBubble(live);
  const show = useSharedValue(0);
  useEffect(() => {
    if (live) {
      show.set(withSpring(1, { damping: 14, stiffness: 220 }));
      return;
    }
    show.set(withTiming(0, { duration: 220 }));
    const t = setTimeout(() => setBubble(null), 260);
    return () => clearTimeout(t);
  }, [live, show]);
  const dimStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, show.get()) }));
  const bubbleStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, show.get()),
    transform: [{ scale: interpolate(show.get(), [0, 1], [0.7, 1]) }],
  }));
  if (!bubble) return null;
  const text = bubble.done
    ? bubble.kind === 'in'
      ? `Welcome${bubble.name ? `, ${bubble.name}` : ''}!`
      : 'Signed out. See you soon!'
    : bubble.kind === 'in'
      ? 'Signing in…'
      : 'Signing out…';

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={live ? 'auto' : 'none'}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.dim, dimStyle]} />
      <View style={styles.center} pointerEvents="none">
        <Animated.View style={[styles.bubble, { backgroundColor: theme.background, borderColor: theme.backgroundSelected }, bubbleStyle]}>
          <View style={styles.mark}>
            {bubble.done ? <Check color={theme.tint} /> : <ActivityIndicator color={theme.tint} />}
          </View>
          <Animated.View key={text} entering={FadeIn.duration(180)}>
            <ThemedText style={styles.text}>{text}</ThemedText>
          </Animated.View>
        </Animated.View>
      </View>
    </View>
  );
}

/** A check in a circle that pops in with a little bounce. */
function Check({ color }: { color: string }) {
  const scale = useSharedValue(0);
  useEffect(() => {
    scale.set(withSequence(withTiming(1.25, { duration: 160 }), withSpring(1, { damping: 8, stiffness: 260 })));
  }, [scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <Animated.View style={[styles.check, { backgroundColor: color }, style]}>
      <View style={styles.tick} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dim: { backgroundColor: 'rgba(241, 245, 250, 0.55)' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four },
  bubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.three,
    paddingLeft: Spacing.three,
    paddingRight: Spacing.four,
    borderRadius: Radius.pill,
    borderWidth: 1,
    boxShadow: FloatingShadow,
  },
  mark: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  check: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  tick: {
    width: 14,
    height: 8,
    borderLeftWidth: 2.5,
    borderBottomWidth: 2.5,
    borderColor: '#ffffff',
    transform: [{ rotate: '-45deg' }],
    marginTop: -3,
  },
  text: { fontSize: 17, fontWeight: 600 },
});
