import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const HOLD_MS = 1500;

/**
 * A red button for something serious, like deleting an account. It only goes
 * ahead once it has been held down: a colour fills it from left to right while
 * it's held, and letting go early empties it again. A plain tap does nothing
 * but say "Keep holding". On phones, VoiceOver and TalkBack users can
 * activate it directly, since holding is hard with them. On the web, where
 * that isn't possible, put a plain alternative next to it (Settings shows the
 * club's email address).
 */
export function HoldToConfirm({ title, onConfirm }: { title: string; onConfirm: () => void }) {
  const theme = useTheme();
  const fill = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hint, setHint] = useState(false);
  const fillStyle = useAnimatedStyle(() => ({ width: `${fill.get() * 100}%` }));

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function start() {
    setHint(false);
    fill.set(withTiming(1, { duration: HOLD_MS, easing: Easing.linear }));
    timer.current = setTimeout(() => {
      timer.current = null;
      fill.set(withTiming(0, { duration: 250 }));
      onConfirm();
    }, HOLD_MS);
  }

  function stop() {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    setHint(true);
    fill.set(withTiming(0, { duration: 200 }));
  }

  return (
    <View style={styles.wrap}>
      <PressScale
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint="Press and hold to confirm"
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={(e) => e.nativeEvent.actionName === 'activate' && onConfirm()}
        onPressIn={start}
        onPressOut={stop}
        scaleTo={0.98}
        style={[styles.button, NO_SELECT, { borderColor: theme.danger }]}>
        <Animated.View style={[styles.fill, { backgroundColor: theme.danger }, fillStyle]} />
        <ThemedText selectable={false} style={[styles.label, { color: theme.danger }]}>
          {title}
        </ThemedText>
      </PressScale>
      <ThemedText type="small" themeColor="textSecondary" aria-live="polite" style={styles.hint}>
        {hint ? 'Keep holding until the bar fills up.' : 'Press and hold to confirm.'}
      </ThemedText>
    </View>
  );
}

/**
 * Phone browsers start selecting text (or show a callout) after about half a
 * second of holding, which would cancel the hold. Turn that off for this button.
 */
const NO_SELECT = Platform.OS === 'web' ? ({ userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' } as object) : null;

const styles = StyleSheet.create({
  wrap: { gap: Spacing.one, alignItems: 'flex-start' },
  button: {
    minHeight: 48,
    paddingHorizontal: Spacing.four,
    borderWidth: 2,
    borderRadius: Radius.input,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  // Light enough that the red label stays readable over it.
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, opacity: 0.18 },
  label: { fontWeight: 700, fontSize: 16 },
  hint: { paddingLeft: Spacing.one },
});
