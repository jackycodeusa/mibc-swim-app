import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { Button } from '@/components/basics';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { Radius, Scale, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const HOLD_MS = 1500;

/**
 * A red button for something serious, like deleting an account. It only goes
 * ahead once it has been held down: a colour fills it from left to right while
 * it's held, and letting go early empties it again. A plain tap does nothing
 * but say "Keep holding" and offer a second button, for anyone who can't hold
 * one down (a tremor, a switch, a screen reader). On phones, VoiceOver and
 * TalkBack users can also activate it directly.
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

  const done = useRef(false);
  // Web: the browser took the touch over (to scroll, say). A phone starts the
  // press a moment after the finger lands, so this can come first.
  const cancelled = useRef(false);

  function start() {
    if (timer.current || cancelled.current) return;
    done.current = false;
    setHint(false);
    fill.set(withTiming(1, { duration: HOLD_MS, easing: Easing.linear }));
    timer.current = setTimeout(() => {
      timer.current = null;
      done.current = true;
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
        // A quick tap (released before the hold finished) says to keep holding.
        onPress={() => !done.current && setHint(true)}
        // Mouse: moving off the button while holding cancels, like letting go.
        onHoverOut={stop}
        {...(Platform.OS === 'web' &&
          ({
            onPointerDown: () => (cancelled.current = false),
            onPointerLeave: stop,
            onPointerCancel: () => {
              cancelled.current = true;
              stop();
            },
          } as object))}
        scaleTo={0.98}
        style={[styles.button, NO_SELECT, { borderColor: theme.danger }]}>
        <Animated.View style={[styles.fill, { backgroundColor: theme.danger }, fillStyle]} />
        <ThemedText selectable={false} style={[styles.label, { color: theme.danger }]}>
          {title}
        </ThemedText>
      </PressScale>
      <ThemedText type="small" themeColor="textSecondary" aria-live="polite" style={styles.hint}>
        {hint ? 'Keep holding until the bar fills up, or use the button below.' : 'Press and hold to confirm.'}
      </ThemedText>
      {hint && <Button title="Confirm without holding" accessibilityLabel={`Confirm without holding: ${title}`} variant="danger" onPress={onConfirm} />}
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
  label: { fontWeight: 600, ...Scale.body },
  hint: { paddingLeft: Spacing.one },
});
