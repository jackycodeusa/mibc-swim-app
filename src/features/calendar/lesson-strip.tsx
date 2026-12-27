import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { StatusPill } from '@/components/basics';
import { LiftBox } from '@/components/lift-box';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { Motion, Scale, Spacing, Type } from '@/constants/theme';

import { formatShortTime } from './dates';
import { isOver, shortName, useKindColors, type CalendarEvent, type EventKind } from './events';
import { dayLabel } from './next-lesson';

/** Fits "Waiting for review" and "with Coach Rowan Tide" on one line each. */
const CARD_W = 208;
const GAP = Spacing.three;
const MAX = 20;

/** The StatusPill key for a lesson. */
const PILL: Partial<Record<EventKind, string>> = { booked: 'confirmed', approved: 'approved', pending: 'pending' };

/**
 * A sideways-scrolling strip of the lessons coming up, soonest first. A lesson
 * leaves it when it ends; `onPast` links to where the finished ones are.
 */
export function LessonStrip({
  events,
  now,
  who,
  onPress,
  onPast,
}: {
  events: CalendarEvent[];
  /** The club's time to the minute, from useNow(). */
  now: string;
  /** 'swimmer' (an instructor's own strip) names the swimmer; 'both' (a family's or the club's) adds who teaches it. */
  who: 'swimmer' | 'both';
  onPress?: (e: CalendarEvent) => void;
  onPast?: () => void;
}) {
  const kindColors = useKindColors();
  const [boxW, setBoxW] = useState(0);
  const [contentW, setContentW] = useState(0);

  const items = events
    .filter((e) => (e.kind === 'booked' || e.kind === 'approved' || e.kind === 'pending') && !isOver(e, now))
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, MAX);
  // "Next" is the next booked lesson, not one still waiting for review or payment.
  const nextBooked = items.findIndex((e) => e.kind === 'booked');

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
  const when = (e: CalendarEvent, i: number) => {
    if (e.kind === 'booked' && e.start.slice(0, 16) <= now) return 'Happening now';
    return `${i === nextBooked ? 'Next: ' : ''}${dayLabel(e.start, now)}`;
  };

  // Only say "scroll sideways" when there is something off to the side.
  const overflows = boxW > 0 && contentW > boxW + 1;

  return (
    <View style={styles.wrap} onLayout={(e) => setBoxW(e.nativeEvent.layout.width)}>
      <View style={styles.head}>
        <ThemedText role="heading" aria-level={2} style={Type.h2}>
          {items.some((e) => dayLabel(e.start, now) === 'Today') ? 'Today and coming up' : 'Coming up'}
        </ThemedText>
        {onPast ? (
          <PressScale accessibilityRole="link" onPress={onPast} hitSlop={12}>
            <ThemedText type="smallBold" themeColor="link">
              See past lessons
            </ThemedText>
          </PressScale>
        ) : (
          overflows && (
            <ThemedText type="small" themeColor="textSecondary">
              {Platform.OS === 'web' ? 'Scroll sideways' : 'Swipe sideways'}
            </ThemedText>
          )
        )}
      </View>
      <ScrollView
        horizontal
        style={styles.scroller}
        onContentSizeChange={(w) => setContentW(w)}
        showsHorizontalScrollIndicator={Platform.OS === 'web'}
        snapToInterval={CARD_W + GAP}
        decelerationRate="fast"
        contentContainerStyle={styles.row}>
        {items.map((e, i) => (
            <Animated.View key={e.id} entering={FadeIn.duration(Motion.menu)}>
              <LiftBox
                onPress={onPress && (() => onPress(e))}
                color={kindColors[e.kind]}
                containerStyle={{ flexGrow: 1 }}
                style={styles.card}>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {when(e, i)}
                </ThemedText>
                <ThemedText style={styles.time}>{formatShortTime(e.start)}</ThemedText>
                <ThemedText type="smallBold" numberOfLines={1}>
                  {nameOf(e)}
                </ThemedText>
                {coachOf(e)}
                <View style={styles.cardMeta}>
                  <StatusPill status={PILL[e.kind] ?? e.kind} />
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  {e.lengthMinutes} minutes
                </ThemedText>
              </LiftBox>
            </Animated.View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  // Room for a card to rise and cast its shadow without being cut off.
  row: { gap: GAP, paddingTop: Spacing.two, paddingBottom: Spacing.three, paddingHorizontal: Spacing.one },
  // Undoes that side room, so the first card lines up with the boxes above.
  scroller: { marginHorizontal: -Spacing.one },
  card: { width: CARD_W, gap: Spacing.one },
  time: { ...Scale.title, fontWeight: 600, fontVariant: ['tabular-nums'] },
  cardMeta: { flexDirection: 'row', marginVertical: Spacing.one },
});
