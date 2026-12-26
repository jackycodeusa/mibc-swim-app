import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';

import { QUOTES } from './quotes';

const SHOW_MS = 7000;
const FADE_MS = 400;

/**
 * A swim or science quote that fades to the next one every few seconds.
 * Moves to a random quote after the first paint, so it isn't always the same one.
 */
export function QuoteRotator({ compact, align = 'center' }: { compact?: boolean; align?: 'center' | 'left' }) {
  // Start on the first quote (the web page is rendered on the server first and
  // must match), then jump to a random one so it isn't always the same.
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setIndex(Math.floor(Math.random() * QUOTES.length)), 0);
    return () => clearTimeout(t);
  }, []);
  const opacity = useSharedValue(0);
  const style = useAnimatedStyle(() => ({
    opacity: opacity.get(),
  }));

  useEffect(() => {
    opacity.set(withTiming(1, { duration: FADE_MS }));
    const out = setTimeout(() => opacity.set(withTiming(0, { duration: FADE_MS })), SHOW_MS - FADE_MS);
    const next = setTimeout(() => setIndex((i) => (i + 1) % QUOTES.length), SHOW_MS);
    return () => {
      clearTimeout(out);
      clearTimeout(next);
    };
  }, [index, opacity]);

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
        <ThemedText type="small" themeColor="textSecondary" style={{ textAlign, marginTop: Spacing.one }}>
          {q.by === 'Science fact' ? 'Science fact' : `— ${q.by}`}
        </ThemedText>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { minHeight: 96, justifyContent: 'center', paddingHorizontal: Spacing.three },
  compact: { minHeight: 80, paddingHorizontal: 0 },
});
