import { StyleSheet, View } from 'react-native';

import { ToggleTrack } from '@/components/controls';
import { Icon } from '@/components/icons';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { AvailabilityWindow, Weekday } from '@/types/booking';

import { formatTime, LAST_TIME, sortWindows, stepTime, toMinutes, WEEKDAYS } from './availability';

/**
 * Weekly availability: tap a day to turn it on, then set from and to times in
 * 30-minute steps. A day can have more than one block (e.g. morning and after school).
 */
export function AvailabilityEditor({
  value,
  onChange,
}: {
  value: AvailabilityWindow[];
  onChange: (next: AvailabilityWindow[]) => void;
}) {
  const theme = useTheme();

  const onDay = (day: Weekday) => value.filter((w) => w.weekday === day);
  const replace = (day: Weekday, windows: AvailabilityWindow[]) =>
    onChange(sortWindows([...value.filter((w) => w.weekday !== day), ...windows]));

  function addWindow(day: Weekday) {
    const current = onDay(day);
    // Weekdays start after school; weekends start in the morning.
    const weekend = day === 'sat' || day === 'sun';
    const after = current.length ? current[current.length - 1].to : weekend ? '09:00' : '15:00';
    const from = toMinutes(after) >= toMinutes(LAST_TIME) - 60 ? '09:00' : after;
    replace(day, [...current, { weekday: day, from, to: stepTime(from, 6) }]);
  }

  return (
    <View style={styles.days}>
      {WEEKDAYS.map((d) => {
        const windows = onDay(d.value);
        const on = windows.length > 0;
        return (
          <View
            key={d.value}
            style={[styles.day, { borderColor: on ? theme.tint : theme.backgroundSelected, backgroundColor: theme.background }]}>
            <PressScale
              accessibilityRole="switch"
              accessibilityState={{ checked: on }}
              aria-checked={on}
              accessibilityLabel={`${d.long}: ${on ? 'available' : 'not available'}`}
              scaleTo={0.99}
              onPress={() => (on ? replace(d.value, []) : addWindow(d.value))}
              style={styles.dayHead}>
              <ThemedText type="smallBold">{d.long}</ThemedText>
              <ToggleTrack on={on} />
            </PressScale>
            {windows.map((w, i) => (
              <View key={`${w.from}-${i}`} style={styles.window}>
                <View style={styles.pair}>
                  <TimeStepper
                    label={`${d.long} from`}
                    value={w.from}
                    onChange={(from) => replace(d.value, windows.map((x, j) => (j === i ? { ...x, from } : x)))}
                  />
                  <ThemedText type="small" themeColor="textSecondary">
                    to
                  </ThemedText>
                </View>
                <View style={[styles.pair, styles.grow]}>
                  <TimeStepper
                    label={`${d.long} to`}
                    value={w.to}
                    onChange={(to) => replace(d.value, windows.map((x, j) => (j === i ? { ...x, to } : x)))}
                  />
                  <PressScale
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${d.long} ${formatTime(w.from)} to ${formatTime(w.to)}`}
                    containerStyle={styles.atEnd}
                    onPress={() => replace(d.value, windows.filter((_, j) => j !== i))}
                    style={({ hovered }) => [
                      styles.remove,
                      { borderColor: theme.backgroundSelected, backgroundColor: hovered ? theme.backgroundElement : theme.background },
                    ]}>
                    <Icon name="close" size={16} color={theme.danger} />
                    <ThemedText type="smallBold" style={{ color: theme.danger }}>
                      Remove
                    </ThemedText>
                  </PressScale>
                </View>
              </View>
            ))}
            {on && (
              <ThemedText
                type="linkPrimary"
                style={styles.add}
                accessibilityRole="button"
                onPress={() => addWindow(d.value)}>
                Add another time on {d.long}
              </ThemedText>
            )}
          </View>
        );
      })}
    </View>
  );
}

/** "−  3:30 PM  +" in 30-minute steps. */
function TimeStepper({ label, value, onChange }: { label: string; value: string; onChange: (next: string) => void }) {
  const theme = useTheme();
  const button = (sign: -1 | 1) => (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${sign < 0 ? 'earlier' : 'later'}`}
      onPress={() => onChange(stepTime(value, sign))}
      style={[styles.stepButton, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText style={[styles.stepSign, { color: theme.link }]}>
        {sign < 0 ? '−' : '+'}
      </ThemedText>
    </PressScale>
  );
  return (
    <View style={[styles.stepper, { borderColor: theme.backgroundSelected }]} accessibilityLabel={`${label} ${formatTime(value)}`}>
      {button(-1)}
      <ThemedText type="small" style={styles.time}>
        {formatTime(value)}
      </ThemedText>
      {button(1)}
    </View>
  );
}

const styles = StyleSheet.create({
  days: { gap: Spacing.two },
  day: { borderWidth: BorderWidth, borderRadius: Radius.card, padding: Spacing.three, gap: Spacing.two },
  dayHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  // On one row with Remove at the end. A phone puts "from, to" on one line and the end time with Remove under it.
  window: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  pair: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  grow: { flexGrow: 1 },
  atEnd: { marginLeft: 'auto' },
  stepper: { flexDirection: 'row', alignItems: 'center', borderWidth: BorderWidth, borderRadius: Radius.input, padding: 2, gap: Spacing.one },
  stepButton: { width: 44, height: 44, borderRadius: Radius.small, alignItems: 'center', justifyContent: 'center' },
  stepSign: { fontSize: 20, lineHeight: 24, fontWeight: 600 },
  time: { minWidth: 64, textAlign: 'center', fontVariant: ['tabular-nums'] },
  remove: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: Spacing.two + Spacing.half,
    borderWidth: BorderWidth,
    borderRadius: Radius.small,
  },
  add: { fontSize: 14 },
});
