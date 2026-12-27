import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { ThemedText } from '@/components/themed-text';
import { BRAND_NAVY } from '@/constants/club';
import { Scale, Spacing } from '@/constants/theme';
import { useAuthBubble, type AuthBubble } from '@/features/auth/session';

/** The swirl from the club logo, in white, cut from the app's splash icon. */
const SWIRL = require('@/assets/images/brand/club-wave-white.png');

/** A lighter navy for the second, slower wave behind the front one. */
const BACK_WAVE = '#4A4E9C';
/** One wave crest to the next, and how tall the wavy edge is. */
const PERIOD = 180;
const EDGE = 30;
const RISE_MS = 520;
const LEAVE_MS = 640;

/**
 * Signing in or out: a navy wave (the splash screen's colour) rolls up over
 * the screen with the club's swirl spinning in the middle and "Signing in…".
 * The screen switches underneath, the swirl settles and says "Welcome, Pat"
 * (or "Signed out"), and the wave carries on up and off the top.
 */
export function AuthWave() {
  const live = useAuthBubble();
  const { width, height } = useWindowDimensions();
  const still = useReducedMotion();
  // Keep showing the last message while the wave leaves. (Exit animations that
  // remove views crash on web, so the leaving is driven by hand.)
  const [shown, setShown] = useState<AuthBubble | null>(live);
  if (live && live !== shown) setShown(live);

  // 0 below the screen, 1 covering it, 2 gone off the top.
  const cover = useSharedValue(0);
  const roll = useSharedValue(0);
  const spin = useSharedValue(0);

  const showing = !!live;
  useEffect(() => {
    if (showing) {
      if (cover.get() >= 1.5) cover.set(0); // a new one while the last was leaving
      cover.set(withTiming(1, { duration: still ? 160 : RISE_MS, easing: Easing.out(Easing.cubic) }));
      if (!still) roll.set(withRepeat(withTiming(1, { duration: 1500, easing: Easing.linear }), -1, false));
      return;
    }
    cover.set(withTiming(2, { duration: still ? 160 : LEAVE_MS, easing: Easing.in(Easing.cubic) }));
    const t = setTimeout(() => {
      setShown(null);
      cancelAnimation(roll);
      cover.set(0);
    }, (still ? 160 : LEAVE_MS) + 40);
    return () => clearTimeout(t);
  }, [showing, still, cover, roll]);

  const done = !!shown?.done;
  useEffect(() => {
    if (still) return;
    if (!shown) return;
    if (!done) {
      spin.set(0);
      spin.set(withRepeat(withTiming(1, { duration: 1100, easing: Easing.linear }), -1, false));
    } else {
      // Finish the turn it's on, then settle.
      cancelAnimation(spin);
      spin.set(withTiming(1, { duration: 360, easing: Easing.out(Easing.cubic) }));
    }
  }, [done, still, spin, shown]);

  const sheet = useAnimatedStyle(() => {
    const c = cover.get();
    if (still) return { opacity: c <= 1 ? c : 2 - c };
    return {
      transform: [{ translateY: interpolate(c, [0, 1, 2], [height + EDGE * 2, 0, -(height + EDGE * 2)]) }],
    };
  });
  const front = useAnimatedStyle(() => ({ transform: [{ translateX: -roll.get() * PERIOD }] }));
  const back = useAnimatedStyle(() => ({ transform: [{ translateX: -PERIOD + roll.get() * PERIOD }] }));
  const swirl = useAnimatedStyle(() => ({ transform: [{ rotate: `${-spin.get() * 360}deg` }] }));

  if (!shown) return null;
  const text = shown.done
    ? shown.kind === 'in'
      ? `Welcome${shown.name ? `, ${shown.name}` : ''}`
      : 'Signed out'
    : shown.kind === 'in'
      ? 'Signing in…'
      : 'Signing out…';
  const waveWidth = width + PERIOD * 2;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={live ? 'auto' : 'none'} accessibilityLiveRegion="polite">
      <Animated.View style={[StyleSheet.absoluteFill, sheet]}>
        {/* The wavy leading edge: a slower, lighter wave behind the navy one. */}
        <View style={[styles.edge, styles.top]}>
          <Animated.View style={[styles.waveRow, { width: waveWidth }, back]}>
            <Wave width={waveWidth} color={BACK_WAVE} lift={8} />
          </Animated.View>
          <Animated.View style={[styles.waveRow, { width: waveWidth }, front]}>
            <Wave width={waveWidth} color={BRAND_NAVY} />
          </Animated.View>
        </View>
        <View style={[styles.body, { backgroundColor: BRAND_NAVY }]}>
          <View style={styles.swirlBox}>
            {shown.done && <Ripple />}
            <Animated.View style={swirl}>
              <Image source={SWIRL} style={styles.swirl} contentFit="contain" accessible={false} accessibilityLabel="" />
            </Animated.View>
          </View>
          <Animated.View key={text} entering={FadeIn.duration(200)}>
            <ThemedText style={styles.text} accessibilityRole="text">
              {text}
            </ThemedText>
          </Animated.View>
        </View>
        {/* The trailing edge is wavy too, so the wave looks like water as it leaves. */}
        <View style={[styles.edge, styles.bottom]}>
          <Animated.View style={[styles.waveRow, { width: waveWidth }, front]}>
            <Wave width={waveWidth} color={BRAND_NAVY} flip />
          </Animated.View>
        </View>
      </Animated.View>
    </View>
  );
}

/** A white ring that ripples out from the swirl once the sign-in or out is done. */
function Ripple() {
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) }));
  }, [p]);
  const style = useAnimatedStyle(() => ({
    opacity: 0.6 * (1 - p.get()),
    transform: [{ scale: 1 + p.get() * 0.9 }],
  }));
  return <Animated.View pointerEvents="none" style={[styles.ripple, style]} />;
}

/** A row of smooth crests, `width` wide, filled below (or above when `flip`). */
function Wave({ width, color, flip, lift = 0 }: { width: number; color: string; flip?: boolean; lift?: number }) {
  const mid = EDGE / 2 + lift / 2;
  const amp = EDGE / 2 - 3;
  let d = `M0 ${mid}`;
  for (let x = 0; x < width; x += PERIOD) {
    d += ` Q${x + PERIOD / 4} ${mid - amp} ${x + PERIOD / 2} ${mid} T${x + PERIOD} ${mid}`;
  }
  d += ` L${width} ${EDGE + 1} L0 ${EDGE + 1} Z`;
  return (
    <Svg width={width} height={EDGE} style={flip ? styles.flip : undefined}>
      <Path d={d} fill={color} />
    </Svg>
  );
}

const SWIRL_SIZE = 104;

const styles = StyleSheet.create({
  edge: { position: 'absolute', left: 0, right: 0, height: EDGE, overflow: 'hidden' },
  top: { top: -EDGE + 1 },
  bottom: { bottom: -EDGE + 1 },
  waveRow: { position: 'absolute', left: 0, top: 0, height: EDGE },
  flip: { transform: [{ scaleY: -1 }] },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.four, padding: Spacing.four },
  swirlBox: { width: SWIRL_SIZE, height: SWIRL_SIZE },
  swirl: { width: SWIRL_SIZE, height: SWIRL_SIZE },
  ripple: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: SWIRL_SIZE / 2,
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  text: { color: '#FFFFFF', ...Scale.title, fontWeight: 700, textAlign: 'center' },
});
