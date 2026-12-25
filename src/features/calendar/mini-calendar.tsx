import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { CloseButton } from '@/components/close-button';
import { FadeInSoft, PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, CardShadow, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { addMonths, dateKey, formatLongDate, fromKey, monthGrid, pacificToday, rangeLabel, step } from './dates';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

/** One small month to pick a day from. It opens on the month of `value`. */
export function MiniCalendar({
  label,
  value,
  min,
  onPick,
  onClose,
}: {
  label: string;
  value?: string;
  /** The first day that can be picked, "2027-01-16". */
  min?: string;
  onPick: (key: string) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  // Thumb-size days on a phone, smaller ones where there is a wide window.
  const size = useWindowDimensions().width < 600 ? 44 : 36;
  const today = pacificToday();
  const [month, setMonth] = useState(() => addMonths(fromKey(value ?? (min && min > today ? min : today)), 0));
  const lastOfPrevious = dateKey(new Date(month.getFullYear(), month.getMonth(), 0));
  const atStart = !!min && lastOfPrevious < min;

  const arrow = (dir: -1 | 1) => {
    const off = dir < 0 && atStart;
    return (
      <PressScale
        accessibilityRole="button"
        accessibilityLabel={dir < 0 ? 'Previous month' : 'Next month'}
        disabled={off}
        onPress={() => setMonth((m) => step(m, 'month', dir))}
        style={({ hovered }) => [
          styles.arrow,
          { width: size, height: size },
          hovered && !off && { backgroundColor: theme.backgroundElement },
          off && styles.off,
        ]}>
        <ThemedText style={styles.arrowText}>{dir < 0 ? '‹' : '›'}</ThemedText>
      </PressScale>
    );
  };

  return (
    <Animated.View
      entering={FadeInSoft}
      role="group"
      aria-label={`${label}: calendar`}
      style={[styles.sheet, { backgroundColor: theme.background, borderColor: theme.backgroundSelected }]}>
      <View style={styles.head}>
        {arrow(-1)}
        <ThemedText style={styles.month} aria-live="polite">
          {rangeLabel(month, 'month')}
        </ThemedText>
        {arrow(1)}
        <View style={styles.close}>
          <CloseButton label="Close calendar" onPress={onClose} />
        </View>
      </View>
      <View style={styles.week}>
        {WEEKDAYS.map((d) => (
          <ThemedText key={d} type="small" themeColor="textSecondary" style={styles.weekday}>
            {d}
          </ThemedText>
        ))}
      </View>
      {monthGrid(month).map((week, w) => (
        <View key={w} style={styles.week}>
          {week.map((day, i) => {
            if (!day) return <View key={i} style={styles.cell} />;
            const key = dateKey(day);
            const on = key === value;
            const off = !!min && key < min;
            return (
              <PressScale
                key={i}
                accessibilityRole="button"
                accessibilityLabel={formatLongDate(key)}
                accessibilityState={{ selected: on, disabled: off }}
                disabled={off}
                onPress={() => onPick(key)}
                containerStyle={styles.cell}
                style={({ hovered }) => [
                  styles.day,
                  { height: size, borderColor: key === today ? theme.tint : 'transparent' },
                  on ? { backgroundColor: theme.tint } : hovered && !off && { backgroundColor: theme.tintSoft },
                ]}>
                <ThemedText style={[styles.dayText, { color: on ? theme.onTint : off ? theme.inputBorder : theme.text }]}>
                  {day.getDate()}
                </ThemedText>
              </PressScale>
            );
          })}
        </View>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    width: '100%',
    maxWidth: 340,
    padding: Spacing.two,
    borderRadius: Radius.card,
    borderWidth: BorderWidth,
    boxShadow: CardShadow,
  },
  head: { flexDirection: 'row', alignItems: 'center' },
  month: { flex: 1, textAlign: 'center', fontSize: 15, lineHeight: 22, fontWeight: 600 },
  close: { paddingHorizontal: Spacing.two },
  arrow: { borderRadius: Radius.button, alignItems: 'center', justifyContent: 'center' },
  arrowText: { fontSize: 24, lineHeight: 28 },
  off: { opacity: 0.3 },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12 },
  cell: { flex: 1 },
  day: { borderWidth: 1, borderRadius: Radius.button, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 14, lineHeight: 20, fontWeight: 500, fontVariant: ['tabular-nums'] },
});
