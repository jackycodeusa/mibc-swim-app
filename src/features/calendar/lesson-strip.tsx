import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, CardShadow, Motion, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { formatShortTime, pacificNow } from './dates';
import { EVENT_KINDS, shortName, type CalendarEvent } from './events';

const CARD_W = 168;
const GAP = Spacing.two;
const PAST_DAYS = 14;
const AHEAD_DAYS = 60;
const MAX = 30;

/** Days between two "2027-01-12" keys. */
const dayNumber = (key: string) => Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10))) / 86_400_000;

/** A Pacific wall-clock time ("2027-01-12T16:00") moved by whole days. */
const shiftDays = (key: string, days: number) => new Date(Date.parse(`${key}Z`) + days * 86_400_000).toISOString().slice(0, 16);

function dayLabel(start: string, nowKey: string) {
  const d = new Date(start);
  const diff = Math.round(dayNumber(start) - dayNumber(nowKey));
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/**
 * A sideways-scrolling strip of recent and upcoming lessons, like a little
 * wheel. Opens scrolled to the next lesson; swipe left to see what's coming,
 * right to see what just happened. `who` decides the name on each card.
 */
export function LessonStrip({
  events,
  who,
  onPress,
  title = 'Recent and upcoming',
}: {
  events: CalendarEvent[];
  who: 'swimmer' | 'instructor';
  onPress?: (e: CalendarEvent) => void;
  title?: string;
}) {
  const theme = useTheme();
  // Lesson starts are Pacific wall-clock times, so "now" is too.
  const [nowKey] = useState(() => pacificNow().slice(0, 16));
  const scroller = useRef<ScrollViewInstance>(null);
  const [boxW, setBoxW] = useState(0);
  const [contentW, setContentW] = useState(0);

  const { items, nextBooked, focus } = useMemo(() => {
    const from = shiftDays(nowKey, -PAST_DAYS);
    const to = shiftDays(nowKey, AHEAD_DAYS);
    const lessons = events
      .filter((e) => e.kind === 'booked' || e.kind === 'approved' || e.kind === 'pending')
      .sort((a, b) => a.start.localeCompare(b.start));
    let shown = lessons.filter((e) => e.start >= from && e.start <= to);
    // Nothing close by (the sample lessons are in January): show the next ones anyway.
    if (shown.length === 0) shown = lessons.filter((e) => e.start >= nowKey).slice(0, MAX);
    const past = shown.filter((e) => e.start < nowKey).slice(-Math.floor(MAX / 3));
    const upcoming = shown.filter((e) => e.start >= nowKey).slice(0, MAX - past.length);
    const all = [...past, ...upcoming];
    // "Next" is the next booked lesson, not one still waiting for review or payment.
    const nextBooked = all.findIndex((e, i) => i >= past.length && e.kind === 'booked');
    // The strip opens on (and outlines) the next booked lesson, or else the first one coming up.
    return { items: all, nextBooked, focus: nextBooked >= 0 ? nextBooked : past.length };
  }, [events, nowKey]);

  useEffect(() => {
    if (!focus) return;
    const t = setTimeout(() => scroller.current?.scrollTo({ x: Math.max(0, focus - 0.5) * (CARD_W + GAP), animated: true }), 350);
    return () => clearTimeout(t);
  }, [focus]);

  if (items.length === 0) return null;
  // Only say "scroll sideways" when there is something off to the side.
  const overflows = boxW > 0 && contentW > boxW + 1;
  // One lesson on a phone fills the width instead of sitting in a small card.
  const cardW = items.length === 1 && boxW > 0 && boxW < 600 ? boxW : CARD_W;

  return (
    <View style={styles.wrap} onLayout={(e) => setBoxW(e.nativeEvent.layout.width)}>
      <View style={styles.head}>
        <ThemedText type="smallBold">{title}</ThemedText>
        {overflows && (
          <ThemedText type="small" themeColor="textSecondary">
            {Platform.OS === 'web' ? 'Scroll sideways' : 'Swipe sideways'}
          </ThemedText>
        )}
      </View>
      <ScrollView
        ref={scroller}
        horizontal
        onContentSizeChange={(w) => setContentW(w)}
        showsHorizontalScrollIndicator={Platform.OS === 'web'}
        snapToInterval={CARD_W + GAP}
        decelerationRate="fast"
        contentContainerStyle={styles.row}>
        {items.map((e, i) => {
          const past = e.start < nowKey;
          const kind = EVENT_KINDS[e.kind];
          const name =
            who === 'instructor'
              ? (e.instructor?.name ?? 'Instructor')
              : e.people.length > 1
                ? e.people.map((p) => shortName(p.swimmer?.name) || 'Swimmer').join(' & ')
                : (e.swimmer?.name ?? e.label);
          return (
            <Animated.View key={e.id} entering={FadeIn.duration(Motion.menu)}>
              <PressScale
                accessibilityRole={onPress ? 'button' : undefined}
                disabled={!onPress}
                onPress={() => onPress?.(e)}
                style={({ hovered }) => [
                  styles.card,
                  {
                    width: cardW,
                    borderColor: i === focus ? theme.tint : theme.backgroundSelected,
                    backgroundColor: hovered && onPress ? theme.backgroundElement : past ? theme.page : theme.background,
                  },
                ]}>
                <ThemedText type="small" themeColor="textSecondary">
                  {i === nextBooked ? 'Next: ' : ''}
                  {dayLabel(e.start, nowKey)}
                </ThemedText>
                <ThemedText style={styles.time}>{formatShortTime(e.start)}</ThemedText>
                <ThemedText type="smallBold" numberOfLines={1}>
                  {name}
                </ThemedText>
                {/* Status as a small dot and quiet label, not a coloured stripe. */}
                <View style={styles.status}>
                  <View style={[styles.dot, { backgroundColor: past ? theme.textTertiary : kind.color }]} />
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.statusText}>
                    {past ? 'Done' : kind.label}
                  </ThemedText>
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  {e.lengthMinutes} minutes
                </ThemedText>
              </PressScale>
            </Animated.View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  row: { gap: GAP, paddingVertical: Spacing.one },
  card: {
    borderWidth: BorderWidth,
    borderRadius: Radius.card,
    padding: Spacing.three,
    gap: 2,
    overflow: 'hidden',
    boxShadow: CardShadow,
  },
  time: { fontSize: 20, lineHeight: 28, fontWeight: 600, fontVariant: ['tabular-nums'] },
  status: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one + Spacing.half },
  dot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { flexShrink: 1 },
});
