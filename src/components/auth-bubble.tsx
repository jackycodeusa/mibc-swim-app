import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  ZoomIn,
  ZoomOut,
} from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { FloatingShadow, Radius, Spacing } from '@/constants/theme';
import { useAuthBubble } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';

/**
 * A bubble that pops up in the middle of the screen while signing in or out:
 * a spinner with "Signing in…", then a check that bounces in with "Welcome,
 * Pat" (or "Signed out"), then it floats away.
 */
export function AuthBubble() {
  const bubble = useAuthBubble();
  const theme = useTheme();
  if (!bubble) return null;
  const text = bubble.done
    ? bubble.kind === 'in'
      ? `Welcome${bubble.name ? `, ${bubble.name}` : ''}!`
      : 'Signed out. See you soon!'
    : bubble.kind === 'in'
      ? 'Signing in…'
      : 'Signing out…';

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="auto">
      <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(220)} style={[StyleSheet.absoluteFill, styles.dim]} />
      <View style={styles.center} pointerEvents="none">
        <Animated.View
          entering={ZoomIn.springify().damping(14).stiffness(220)}
          exiting={ZoomOut.duration(200)}
          style={[styles.bubble, { backgroundColor: theme.background, borderColor: theme.backgroundSelected }]}>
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
