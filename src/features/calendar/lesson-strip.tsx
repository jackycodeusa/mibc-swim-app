import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { StatusPill } from '@/components/basics';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Motion, Radius, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { formatShortTime, pacificNow } from './dates';
import { shortName, type CalendarEvent, type EventKind } from './events';

/** Fits "Waiting for review" and "with Coach Rowan Tide" on one line each. */
const CARD_W = 208;
const GAP = Spacing.two;
const PAST_DAYS = 14;
const AHEAD_DAYS = 60;
const MAX = 30;

/** Days between two "2027-01-12" keys. */
const dayNumber = (key: string) => Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10))) / 86_400_000;

/** A Pacific wall-clock time ("2027-01-12T16:00") moved by whole days. */
const shiftDays = (key: string, days: number) => new Date(Date.parse(`${key}Z`) + days * 86_400_000).toISOString().slice(0, 16);

/** The StatusPill key for a lesson; past lessons read "Done" in neutral grey. */
const PILL: Partial<Record<EventKind, string>> = { booked: 'confirmed', approved: 'approved', pending: 'pending' };
const pillStatus = (kind: EventKind, past: boolean) => (past ? (kind === 'booked' ? 'done' : 'passed') : (PILL[kind] ?? kind));

/** Up to this many lessons show as full-width rows instead of a sideways strip. */
const ROWS_UP_TO = 2;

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
 * right to see what just happened. One or two lessons show as full-width
 * rows instead.
 */
export function LessonStrip({
  events,
  who,
  onPress,
  title = 'Recent and upcoming',
}: {
  events: CalendarEvent[];
  /** 'swimmer' (an instructor's own strip) names the swimmer; 'both' (a family's) adds who teaches it. */
  who: 'swimmer' | 'both';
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
    // The strip opens on the next booked lesson, or else the first one coming up.
    return { items: all, nextBooked, focus: nextBooked >= 0 ? nextBooked : past.length };
  }, [events, nowKey]);

  useEffect(() => {
    if (!focus) return;
    const t = setTimeout(() => scroller.current?.scrollTo({ x: Math.max(0, focus - 0.5) * (CARD_W + GAP), animated: true }), 350);
    return () => clearTimeout(t);
  }, [focus]);

  if (items.length === 0) return null;

  const nameOf = (e: CalendarEvent) => {
    const seen = e.people.filter((p) => !p.theirs);
    if (seen.length > 1) return seen.map((p) => shortName(p.swimmer?.name) || 'Swimmer').join(' & ');
    return (who === 'both' ? shortName(e.swimmer?.name) : e.swimmer?.name) || e.label;
  };
  const coachOf = (e: CalendarEvent) =>
    who === 'both' && e.instructor ? (
      <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
        with {e.instructor.name}
      </ThemedText>
    ) : null;
  const when = (e: CalendarEvent, i: number) => `${i === nextBooked ? 'Next: ' : ''}${dayLabel(e.start, nowKey)}`;

  // One or two lessons: full-width rows (day, time, name, status, length) rather than a small card adrift in the column.
  if (items.length <= ROWS_UP_TO) {
    const inline = boxW >= 520;
    return (
      <View style={styles.wrap} onLayout={(e) => setBoxW(e.nativeEvent.layout.width)}>
        <ThemedText role="heading" aria-level={2} style={Type.h2}>
          {title}
        </ThemedText>
        <Animated.View
          entering={FadeIn.duration(Motion.menu)}
          style={[styles.rows, { borderColor: theme.backgroundSelected, backgroundColor: theme.background }]}>
          {items.map((e, i) => {
            const past = e.start < nowKey;
            return (
              <PressScale
                key={e.id}
                accessibilityRole={onPress ? 'button' : undefined}
                disabled={!onPress}
                onPress={() => onPress?.(e)}
                style={({ hovered }) => [
                  styles.rowCard,
                  i > 0 && { borderTopWidth: BorderWidth, borderTopColor: theme.backgroundSelected },
                  hovered && !!onPress && { backgroundColor: theme.page },
                ]}>
                <View style={styles.rowWhen}>
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                    {when(e, i)}
                  </ThemedText>
                  <ThemedText style={styles.rowTime}>{formatShortTime(e.start)}</ThemedText>
                </View>
                <View style={[styles.rowBody, inline && styles.rowBodyInline]}>
                  <View style={inline && styles.rowName}>
                    <ThemedText type="smallBold" numberOfLines={2}>
                      {nameOf(e)}
                    </ThemedText>
                    {coachOf(e)}
                  </View>
                  <View style={styles.rowMeta}>
                    <StatusPill status={pillStatus(e.kind, past)} />
                    <ThemedText type="small" themeColor="textSecondary">
                      {e.lengthMinutes} min
                    </ThemedText>
                  </View>
                </View>
              </PressScale>
            );
          })}
        </Animated.View>
      </View>
    );
  }

  // Only say "scroll sideways" when there is something off to the side.
  const overflows = boxW > 0 && contentW > boxW + 1;

  return (
    <View style={styles.wrap} onLayout={(e) => setBoxW(e.nativeEvent.layout.width)}>
      <View style={styles.head}>
        <ThemedText role="heading" aria-level={2} style={Type.h2}>
          {title}
        </ThemedText>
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
          return (
            <Animated.View key={e.id} entering={FadeIn.duration(Motion.menu)}>
              <PressScale
                accessibilityRole={onPress ? 'button' : undefined}
                disabled={!onPress}
                onPress={() => onPress?.(e)}
                containerStyle={{ flex: 1 }}
                style={({ hovered }) => [
                  styles.card,
                  {
                    width: CARD_W,
                    borderColor: theme.backgroundSelected,
                    backgroundColor: hovered && onPress ? theme.backgroundElement : past ? theme.page : theme.background,
                  },
                ]}>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {when(e, i)}
                </ThemedText>
                <ThemedText style={styles.time}>{formatShortTime(e.start)}</ThemedText>
                <ThemedText type="smallBold" numberOfLines={1}>
                  {nameOf(e)}
                </ThemedText>
                {coachOf(e)}
                <View style={styles.cardMeta}>
                  <StatusPill status={pillStatus(e.kind, past)} />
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
    flex: 1,
    borderWidth: BorderWidth,
    borderRadius: Radius.card,
    padding: Spacing.three,
    gap: 2,
    overflow: 'hidden',
  },
  time: { fontSize: 20, lineHeight: 28, fontWeight: 600, fontVariant: ['tabular-nums'] },
  cardMeta: { flexDirection: 'row', marginVertical: Spacing.one },
  rows: { borderWidth: BorderWidth, borderRadius: Radius.card, overflow: 'hidden' },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two + Spacing.half,
    paddingHorizontal: Spacing.three,
  },
  rowWhen: { width: 132, flexShrink: 0 },
  rowTime: { fontSize: 16, lineHeight: 22, fontWeight: 600, fontVariant: ['tabular-nums'] },
  rowBody: { flex: 1, minWidth: 0, gap: Spacing.one },
  rowBodyInline: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  rowName: { flex: 1, minWidth: 0 },
  rowMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Spacing.three, rowGap: Spacing.one },
});
