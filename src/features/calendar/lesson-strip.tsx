import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import Animated, { FadeInRight } from 'react-native-reanimated';

import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { formatShortTime } from './dates';
import { EVENT_KINDS, shortName, type CalendarEvent } from './events';

const CARD_W = 168;
const GAP = Spacing.two;
const PAST_DAYS = 14;
const AHEAD_DAYS = 60;
const MAX = 30;

function dayLabel(start: string, now: Date) {
  const d = new Date(start);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(now)) / 86_400_000);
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
  const [now] = useState(() => new Date());
  const scroller = useRef<ScrollViewInstance>(null);
  const [boxW, setBoxW] = useState(0);
  const [contentW, setContentW] = useState(0);

  const { items, firstUpcoming } = useMemo(() => {
    const from = new Date(now.getTime() - PAST_DAYS * 86_400_000).toISOString().slice(0, 16);
    const to = new Date(now.getTime() + AHEAD_DAYS * 86_400_000).toISOString().slice(0, 16);
    const nowKey = now.toISOString().slice(0, 16);
    const lessons = events
      .filter((e) => e.kind === 'booked' || e.kind === 'approved' || e.kind === 'pending')
      .sort((a, b) => a.start.localeCompare(b.start));
    let shown = lessons.filter((e) => e.start >= from && e.start <= to);
    // Nothing close by (the sample lessons are in January): show the next ones anyway.
    if (shown.length === 0) shown = lessons.filter((e) => e.start >= nowKey).slice(0, MAX);
    const past = shown.filter((e) => e.start < nowKey).slice(-Math.floor(MAX / 3));
    const upcoming = shown.filter((e) => e.start >= nowKey).slice(0, MAX - past.length);
    return { items: [...past, ...upcoming], firstUpcoming: past.length };
  }, [events, now]);

  useEffect(() => {
    if (!firstUpcoming) return;
    const t = setTimeout(() => scroller.current?.scrollTo({ x: Math.max(0, firstUpcoming - 0.5) * (CARD_W + GAP), animated: true }), 350);
    return () => clearTimeout(t);
  }, [firstUpcoming]);

  if (items.length === 0) return null;
  const nowKey = now.toISOString().slice(0, 16);
  // "Next" is the next booked lesson, not one still waiting for review or payment.
  const nextBooked = items.findIndex((e, i) => i >= firstUpcoming && e.kind === 'booked');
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
            <Animated.View key={e.id} entering={FadeInRight.delay(Math.min(i, 8) * 45).duration(260)}>
              <PressScale
                accessibilityRole="button"
                accessibilityLabel={`${dayLabel(e.start, now)}, ${formatShortTime(e.start)}, ${name}, ${past ? 'done' : kind.label}`}
                disabled={!onPress}
                onPress={() => onPress?.(e)}
                style={({ hovered }) => [
                  styles.card,
                  {
                    width: cardW,
                    borderColor: i === firstUpcoming ? theme.tint : theme.backgroundSelected,
                    backgroundColor: hovered ? theme.page : past ? theme.backgroundElement : theme.background,
                  },
                ]}>
                <View style={[styles.bar, { backgroundColor: kind.color }]} />
                <ThemedText type="small" themeColor="textSecondary">
                  {i === nextBooked ? 'Next: ' : ''}
                  {dayLabel(e.start, now)}
                </ThemedText>
                <ThemedText style={styles.time}>{formatShortTime(e.start)}</ThemedText>
                <ThemedText type="smallBold" numberOfLines={1}>
                  {name}
                </ThemedText>
                <ThemedText type="smallBold" themeColor="textSecondary" numberOfLines={1}>
                  {past ? 'Done' : kind.label}
                </ThemedText>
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
    paddingTop: Spacing.three + 4,
    gap: 2,
    overflow: 'hidden',
  },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, height: 4 },
  time: { fontSize: 22, lineHeight: 28, fontWeight: 700 },
});
