import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { SelectMenu, ToggleTrack } from '@/components/controls';
import { Icon, type IconName } from '@/components/icons';
import { FadeInSoft, PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Radius, Spacing, Type } from '@/constants/theme';
import { useControlHeight } from '@/hooks/use-dense';
import { useTheme } from '@/hooks/use-theme';
import type { AvailabilityWindow, Weekday } from '@/types/booking';

import { FIRST_TIME, formatTime, fromMinutes, LAST_TIME, sortWindows, STEP_MINUTES, stepTime, toMinutes, WEEKDAYS } from './availability';

/** The times a picker offers from `first` on, always with the one already chosen. `before` leaves out that time and later. */
function timesFrom(first: string, chosen: string, before?: string) {
  const end = before ? toMinutes(before) - STEP_MINUTES : toMinutes(LAST_TIME);
  const minutes = new Set([toMinutes(chosen)]);
  for (let m = toMinutes(first); m <= end; m += STEP_MINUTES) minutes.add(m);
  return [...minutes]
    .sort((a, b) => a - b)
    .map((m) => ({ value: fromMinutes(m), label: formatTime(fromMinutes(m)) }));
}

/**
 * Weekly availability, one line per day: switch the day on, then pick its
 * from and to times. The plus adds a second block to a day (morning and after
 * school, say).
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

  /** Moving the start past the end takes the end along, keeping the block as long as it was. */
  const startAt = (w: AvailabilityWindow, from: string): AvailabilityWindow => {
    const length = Math.max(STEP_MINUTES, toMinutes(w.to) - toMinutes(w.from));
    return { ...w, from, to: toMinutes(w.to) > toMinutes(from) ? w.to : fromMinutes(Math.min(toMinutes(LAST_TIME), toMinutes(from) + length)) };
  };

  // A phone puts the times under the day's name.
  const stack = useWindowDimensions().width < 600;
  return (
    <View style={[styles.days, { borderColor: theme.glassBorder, backgroundColor: theme.glass }]}>
      {WEEKDAYS.map((d, row) => {
        const windows = onDay(d.value);
        const on = windows.length > 0;
        return (
          <View key={d.value} style={[styles.day, stack && styles.dayStacked, row > 0 && { borderTopWidth: BorderWidth, borderTopColor: theme.backgroundSelected }]}>
            <PressScale
              accessibilityRole="switch"
              accessibilityState={{ checked: on }}
              aria-checked={on}
              accessibilityLabel={`${d.long}: ${on ? 'available' : 'not available'}`}
              onPress={() => (on ? replace(d.value, []) : addWindow(d.value))}
              containerStyle={styles.dayName}
              style={styles.dayHead}>
              <ToggleTrack on={on} />
              <ThemedText style={[Type.cardTitle, !on && { color: theme.textSecondary }]}>{d.long}</ThemedText>
            </PressScale>
            {on ? (
              <View style={[styles.windows, stack && styles.windowsStacked]}>
                {windows.map((w, i) => (
                  <Animated.View key={i} entering={FadeInSoft} style={[styles.window, stack && styles.windowTight]}>
                    <View style={styles.time}>
                      <SelectMenu
                        compact
                        title={`${d.long} from`}
                        options={timesFrom(FIRST_TIME, w.from, LAST_TIME)}
                        value={w.from}
                        onChange={(from) => replace(d.value, windows.map((x, j) => (j === i ? startAt(x, from) : x)))}
                      />
                    </View>
                    <ThemedText type="small" themeColor="textSecondary">
                      to
                    </ThemedText>
                    <View style={styles.time}>
                      <SelectMenu
                        compact
                        title={`${d.long} to`}
                        options={timesFrom(fromMinutes(toMinutes(w.from) + STEP_MINUTES), w.to)}
                        value={w.to}
                        onChange={(to) => replace(d.value, windows.map((x, j) => (j === i ? { ...x, to } : x)))}
                      />
                    </View>
                    {/* A day's only block goes away with its switch, so just the extra ones have an X. */}
                    {i === 0 ? (
                      <SmallButton icon="plus" label={`Add another time on ${d.long}`} onPress={() => addWindow(d.value)} />
                    ) : (
                      <SmallButton
                        icon="close"
                        label={`Remove ${d.long} ${formatTime(w.from)} to ${formatTime(w.to)}`}
                        onPress={() => replace(d.value, windows.filter((_, j) => j !== i))}
                      />
                    )}
                  </Animated.View>
                ))}
              </View>
            ) : (
              !stack && (
                <ThemedText type="small" themeColor="textSecondary" style={styles.off}>
                  Not available
                </ThemedText>
              )
            )}
          </View>
        );
      })}
    </View>
  );
}

function SmallButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const theme = useTheme();
  const size = useControlHeight();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ hovered }) => [styles.small, { width: size, height: size }, hovered && { backgroundColor: theme.backgroundElement }]}>
      <Icon name={icon} size={18} color={theme.textSecondary} />
    </PressScale>
  );
}

const styles = StyleSheet.create({
  days: { borderWidth: BorderWidth, borderRadius: Radius.card, overflow: 'hidden' },
  day: { flexDirection: 'row', alignItems: 'flex-start', columnGap: Spacing.three, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, minHeight: 56 },
  dayStacked: { flexDirection: 'column', gap: Spacing.one },
  dayName: { width: 176 },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 40 },
  off: { alignSelf: 'center' },
  windows: { flexGrow: 1, flexShrink: 1, maxWidth: '100%', gap: Spacing.two },
  windowsStacked: { alignSelf: 'stretch' },
  window: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  windowTight: { gap: Spacing.one },
  time: { flexGrow: 1, flexShrink: 1, flexBasis: 96, maxWidth: 136 },
  small: { borderRadius: Radius.small, alignItems: 'center', justifyContent: 'center' },
});
