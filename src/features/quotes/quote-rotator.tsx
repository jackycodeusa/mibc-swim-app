import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { Icon } from '@/components/icons';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { QUOTES } from './quotes';

const SHOW_MS = 7000;
const FADE_MS = 400;
/** The pause button's size. */
const BUTTON = 28;

/**
 * A swim or science quote that fades to the next one every few seconds.
 * Moves to a random quote after the first paint, so it isn't always the same one.
 * A small button stops it, since text that changes by itself is hard for some
 * people to read past. With reduced motion on, it stays on one quote.
 */
export function QuoteRotator({ compact, align = 'center' }: { compact?: boolean; align?: 'center' | 'left' }) {
  // Start on the first quote (the web page is rendered on the server first and
  // must match), then jump to a random one so it isn't always the same.
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setIndex(Math.floor(Math.random() * QUOTES.length)), 0);
    return () => clearTimeout(t);
  }, []);
  const theme = useTheme();
  const still = useReducedMotion();
  const [paused, setPaused] = useState(false);
  const stopped = paused || still;
  const opacity = useSharedValue(0);
  const style = useAnimatedStyle(() => ({
    opacity: opacity.get(),
  }));

  useEffect(() => {
    opacity.set(withTiming(1, { duration: FADE_MS }));
    if (stopped) return;
    const out = setTimeout(() => opacity.set(withTiming(0, { duration: FADE_MS })), SHOW_MS - FADE_MS);
    const next = setTimeout(() => setIndex((i) => (i + 1) % QUOTES.length), SHOW_MS);
    return () => {
      clearTimeout(out);
      clearTimeout(next);
    };
  }, [index, opacity, stopped]);

  const q = QUOTES[index];
  const textAlign = align === 'center' ? 'center' : 'left';
  return (
    // No live region: the quote is decoration, and announcing a new one every
    // few seconds would talk over screen reader users on every page.
    <View style={[styles.box, compact && styles.compact]}>
      <Animated.View style={style}>
        <ThemedText type={compact ? 'small' : 'default'} style={{ textAlign }}>
          “{q.text}”
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={{ textAlign, marginTop: Spacing.one, paddingRight: still ? 0 : BUTTON }}>
          {q.by === 'Science fact' ? 'Science fact' : `— ${q.by}`}
        </ThemedText>
      </Animated.View>
      {!still && (
        <PressScale
          accessibilityRole="button"
          accessibilityLabel={paused ? 'Play quotes' : 'Pause quotes'}
          hitSlop={8}
          onPress={() => setPaused(!paused)}
          containerStyle={[styles.pause, compact && styles.pauseCompact]}
          style={({ hovered }) => [styles.pauseButton, hovered && { backgroundColor: theme.backgroundElement }]}>
          <Icon name={paused ? 'play' : 'pause'} size={14} color={theme.textSecondary} />
        </PressScale>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { minHeight: 96, justifyContent: 'center', paddingHorizontal: Spacing.three },
  compact: { minHeight: 80, paddingHorizontal: 0 },
  pause: { position: 'absolute', right: Spacing.three, bottom: 0 },
  pauseCompact: { right: 0 },
  pauseButton: { width: BUTTON, height: BUTTON, borderRadius: Radius.small, alignItems: 'center', justifyContent: 'center' },
});
