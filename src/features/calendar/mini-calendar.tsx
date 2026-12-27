import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { ArrowButton } from '@/components/arrow-button';
import { CloseButton } from '@/components/close-button';
import { FadeInSoft, PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Radius, Scale, Spacing } from '@/constants/theme';
import { useShadows, useTheme } from '@/hooks/use-theme';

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
  const shadows = useShadows();
  // Thumb-size days on a phone, smaller ones where there is a wide window.
  const size = useWindowDimensions().width < 600 ? 44 : 36;
  const today = pacificToday();
  const [month, setMonth] = useState(() => addMonths(fromKey(value ?? (min && min > today ? min : today)), 0));
  const lastOfPrevious = dateKey(new Date(month.getFullYear(), month.getMonth(), 0));
  const atStart = !!min && lastOfPrevious < min;

  return (
    <Animated.View
      entering={FadeInSoft}
      role="group"
      aria-label={`${label}: calendar`}
      style={[styles.sheet, { borderColor: theme.glassBorder, backgroundColor: theme.background, boxShadow: shadows.box }]}>
      <View style={styles.head}>
        <ArrowButton bare dir={-1} label="Previous month" disabled={atStart} onPress={() => setMonth((m) => step(m, 'month', -1))} />
        <ThemedText style={styles.month} aria-live="polite">
          {rangeLabel(month, 'month')}
        </ThemedText>
        <ArrowButton bare dir={1} label="Next month" onPress={() => setMonth((m) => step(m, 'month', 1))} />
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
                aria-pressed={on}
                {...({ 'aria-current': key === today ? 'date' : undefined } as object)}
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
  },
  head: { flexDirection: 'row', alignItems: 'center' },
  month: { flex: 1, textAlign: 'center', ...Scale.body, fontWeight: 600 },
  close: { paddingHorizontal: Spacing.two },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', ...Scale.caption },
  cell: { flex: 1 },
  day: { borderWidth: 1, borderRadius: Radius.button, alignItems: 'center', justifyContent: 'center' },
  dayText: { ...Scale.small, fontWeight: 500, fontVariant: ['tabular-nums'] },
});
