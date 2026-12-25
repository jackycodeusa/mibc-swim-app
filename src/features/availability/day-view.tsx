import { useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Avatar } from '@/components/avatar';
import { useBoxStyle, useLift } from '@/components/lift-box';
import { FadeInSoft, PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Radius, Spacing } from '@/constants/theme';
import { fromKey, pacificToday } from '@/features/calendar/dates';
import { useTheme } from '@/hooks/use-theme';
import type { AvailabilityWindow, Weekday } from '@/types/booking';

import { formatTime, fromMinutes, toMinutes, WEEKDAYS } from './availability';

/**
 * The simple "who is free on this day" view shared by families (looking at
 * coaches) and instructors (looking at families): pick a day, then one card
 * per person with their 30-minute time slots that day.
 */

const JS_DAY: Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** The club's weekday today (Pacific, whatever the device says), then the rest of the week in order. */
export function weekFromToday(): Weekday[] {
  const today = fromKey(pacificToday()).getDay();
  return Array.from({ length: 7 }, (_, i) => JS_DAY[(today + i) % 7]);
}

/** The 30-minute start times inside a day's windows, e.g. ["15:30", "16:00"]. */
export function slotsOn(day: Weekday, windows: AvailabilityWindow[] | undefined): string[] {
  const out: string[] = [];
  for (const w of windows ?? []) {
    if (w.weekday !== day) continue;
    for (let t = toMinutes(w.from); t + 30 <= toMinutes(w.to); t += 30) out.push(fromMinutes(t));
  }
  return [...new Set(out)].sort();
}

/** Is a 30-minute slot starting at `start` inside one of these windows? */
export function slotFits(day: Weekday, start: string, windows: AvailabilityWindow[] | undefined) {
  const s = toMinutes(start);
  return !!windows?.some((w) => w.weekday === day && toMinutes(w.from) <= s && s + 30 <= toMinutes(w.to));
}

/** Below this tile width "Today" would be cut off, so the tile shows the short day name instead. */
const TODAY_FITS = 42;
/** Widest a day box gets, so the week never stretches into a bar across the page. */
const DAY_MAX = 88;

/**
 * Seven small day boxes, each with how many people are free
 * that day. `label` says once, above the strip, what the numbers count.
 */
export function DayPicker({
  days,
  value,
  onChange,
  countFor,
  label,
  noun = ['free', 'free'],
}: {
  days: Weekday[];
  value: Weekday;
  onChange: (day: Weekday) => void;
  countFor: (day: Weekday) => number;
  /** One small line above the strip, e.g. "Instructors free each day". */
  label?: string;
  /** What the count is, singular and plural, for screen readers: ["instructor", "instructors"]. */
  noun?: [string, string];
}) {
  const windowWidth = useWindowDimensions().width;
  const [rowWidth, setRowWidth] = useState<number>();
  // Before the row is measured, guess from the window (phones have about 32px of page padding).
  const tileWidth = ((rowWidth ?? windowWidth - Spacing.three * 2) - (Spacing.one + Spacing.half) * 6) / 7;
  const todayFits = tileWidth >= TODAY_FITS;
  return (
    <View style={styles.dayStrip}>
      {!!label && (
        <ThemedText type="small" themeColor="textSecondary">
          {label}
        </ThemedText>
      )}
      <View style={styles.days} accessibilityRole="tablist" onLayout={(e) => setRowWidth(e.nativeEvent.layout.width)}>
        {days.map((d, i) => {
          const on = d === value;
          const count = countFor(d);
          const day = WEEKDAYS.find((w) => w.value === d)!;
          return (
            <DayBox
              key={d}
              name={i === 0 && todayFits ? 'Today' : day.short}
              label={`${i === 0 ? 'Today, ' : ''}${day.long}, ${count} ${count === 1 ? noun[0] : noun[1]}`}
              today={i === 0}
              on={on}
              count={count}
              onPress={() => onChange(d)}
            />
          );
        })}
      </View>
    </View>
  );
}

function DayBox({ name, label, today, on, count, onPress }: { name: string; label: string; today: boolean; on: boolean; count: number; onPress: () => void }) {
  const theme = useTheme();
  const base = useBoxStyle();
  const { handlers, moving } = useLift();
  return (
    <PressScale
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      aria-selected={on}
      accessibilityLabel={label}
      onPress={onPress}
      {...handlers}
      containerStyle={styles.dayBox}
      style={styles.dayTarget}>
      <Animated.View style={[base, styles.day, on && { borderColor: theme.tint, backgroundColor: theme.tint }, moving]}>
        <ThemedText numberOfLines={1} style={[styles.dayName, today && styles.dayNameToday, { color: on ? theme.onTint : theme.textSecondary }]}>
          {name}
        </ThemedText>
        <ThemedText style={[styles.dayCount, { color: on ? theme.onTint : count ? theme.text : theme.textSecondary }]}>{count}</ThemedText>
      </Animated.View>
    </PressScale>
  );
}

/** Time slot pills. Ones that also fit your own times are filled in. */
export function TimeSlots({ times, fits }: { times: string[]; fits?: (t: string) => boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.slots}>
      {times.map((t) => {
        const good = fits?.(t) ?? true;
        return (
          <View
            key={t}
            style={[
              styles.slot,
              good
                ? { backgroundColor: theme.tintSoft, borderColor: theme.tint }
                : { backgroundColor: theme.background, borderColor: theme.backgroundSelected },
            ]}>
            <ThemedText type="smallBold" style={{ color: good ? theme.link : theme.textSecondary }}>
              {formatTime(t)}
            </ThemedText>
          </View>
        );
      })}
    </View>
  );
}

/** One person's card: picture, name, a line or two about them, then their times. */
export function PersonCard({
  name,
  photo,
  about,
  children,
}: {
  name: string;
  photo?: string;
  about?: string;
  children: ReactNode;
}) {
  const base = useBoxStyle();
  return (
    <Animated.View entering={FadeInSoft} style={[base, styles.card]}>
      <View style={styles.cardTop}>
        <Avatar photo={photo} size={44} name={name} label={name} />
        <View style={styles.cardText}>
          <ThemedText style={styles.cardName}>{name}</ThemedText>
          {!!about && (
            <ThemedText type="small" themeColor="textSecondary">
              {about}
            </ThemedText>
          )}
        </View>
      </View>
      {children}
    </Animated.View>
  );
}

/** Picks the first day (from today) that has anyone free, so the page never opens empty. */
export function useFirstBusyDay(days: Weekday[], countFor: (d: Weekday) => number, ready: boolean) {
  const [picked, setPicked] = useState<Weekday>();
  const fallback = ready ? (days.find((d) => countFor(d) > 0) ?? days[0]) : days[0];
  return [picked ?? fallback, setPicked] as const;
}

const styles = StyleSheet.create({
  dayStrip: { gap: Spacing.two },
  days: { flexDirection: 'row', gap: Spacing.one + Spacing.half },
  dayBox: { flex: 1, minWidth: 0, maxWidth: DAY_MAX },
  dayTarget: { borderRadius: Radius.card },
  day: {
    paddingVertical: Spacing.two,
    paddingHorizontal: 0,
    minHeight: 44,
    alignItems: 'center',
    gap: 2,
  },
  dayName: { fontSize: 13, lineHeight: 18 },
  dayNameToday: { fontWeight: 600 },
  dayCount: { fontSize: 18, fontWeight: 600, lineHeight: 22, fontVariant: ['tabular-nums'] },
  slots: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  slot: { borderWidth: BorderWidth, borderRadius: Radius.small, paddingHorizontal: Spacing.two + 2, paddingVertical: Spacing.one },
  card: { flex: 1, gap: Spacing.three },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  cardText: { flex: 1, gap: 2 },
  cardName: { fontSize: 17, fontWeight: 600 },
});
