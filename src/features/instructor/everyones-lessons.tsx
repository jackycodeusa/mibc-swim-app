import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ArrowButton } from '@/components/arrow-button';
import { Button, EmptyState } from '@/components/basics';
import { Box, BoxGrid } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Type } from '@/constants/theme';
import { getInstructors, getSlots, getTrades } from '@/data/api';
import { useData } from '@/data/use-data';
import { DateField } from '@/features/calendar/date-field';
import { addDays, dateKey, formatLongDate, formatTimeRange, fromKey, pacificToday } from '@/features/calendar/dates';
import { isRealDate } from '@/features/instructor/slot-form';
import { LoadError } from '@/features/records/load-error';
import { occurrences } from '@/features/scheduling/series';
import { Tag } from '@/features/vouchers/tag';
import type { Slot } from '@/types/booking';

/**
 * Every instructor's lessons on one day, a box for each instructor. It shows
 * when and how full, never whose child it is: an instructor can only read
 * the bookings of families they work with.
 */
export function EveryonesLessons({ instructorId }: { instructorId: string }) {
  // What's in the date box: a whole date, or the part typed so far. The day shown changes once it's whole.
  const [typed, setTyped] = useState(() => pacificToday());
  const [day, setDay] = useState(typed);
  const { data, error } = useData(async () => {
    const [slots, instructors, trades] = await Promise.all([getSlots({ day }), getInstructors(), getTrades()]);
    const onBoard = new Set(trades.filter((t) => t.status === 'open').map((t) => t.slotId));
    const lessons = slots
      .filter((s) => s.status !== 'cancelled')
      .flatMap((slot) =>
        occurrences(slot)
          .filter((o) => o.start.startsWith(day))
          .map((o) => ({ slot, start: o.start, grabs: onBoard.has(slot.id) })),
      )
      .sort((a, b) => a.start.localeCompare(b.start));
    const coaches = instructors
      .map((i) => ({ ...i, lessons: lessons.filter((l) => l.slot.instructorId === i.id) }))
      // Your own box first, then by name.
      .sort((a, b) => Number(b.id === instructorId) - Number(a.id === instructorId) || a.name.localeCompare(b.name));
    return { day, teaching: coaches.filter((c) => c.lessons.length), off: coaches.filter((c) => c.active && !c.lessons.length) };
  }, [day, instructorId]);

  function show(next: string) {
    setTyped(next);
    if (isRealDate(next)) setDay(next);
  }
  const move = (days: number) => show(dateKey(addDays(fromKey(day), days)));
  // While another day loads, don't show the last one under its name.
  const shown = data?.day === day ? data : undefined;

  return (
    <View style={styles.wrap}>
      <View style={styles.pick}>
        <DateField label="Day" value={typed} onChange={show} />
        <View style={styles.arrows}>
          <ArrowButton dir={-1} label="Previous day" onPress={() => move(-1)} />
          <Button title="Today" variant="secondary" onPress={() => show(pacificToday())} />
          <ArrowButton dir={1} label="Next day" onPress={() => move(1)} />
        </View>
      </View>

      {!shown ? (
        error ? (
          <LoadError what="Lessons" error={error} />
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            Loading…
          </ThemedText>
        )
      ) : shown.teaching.length === 0 ? (
        <EmptyState title="Nobody has a lesson on this day." hint="Use the arrows or pick another day." />
      ) : (
        <>
          <ThemedText role="heading" aria-level={2} aria-live="polite" style={Type.h2}>
            {summary(shown.teaching.flatMap((c) => c.lessons.map((l) => l.slot)))}
          </ThemedText>
          <BoxGrid min={300} label={`Lessons on ${formatLongDate(day)}`}>
            {shown.teaching.map((c) => (
              <Box key={c.id}>
                <ThemedText role="heading" aria-level={3} style={Type.cardTitle}>
                  {c.id === instructorId ? `${c.name} (you)` : c.name}
                </ThemedText>
                {c.lessons.map(({ slot, start, grabs }) => (
                  <View key={`${slot.id}@${start}`} style={styles.lesson}>
                    <ThemedText type="small" style={styles.time}>
                      {formatTimeRange(start, slot.lengthMinutes)}
                    </ThemedText>
                    <View style={styles.tags}>
                      {grabs && <Tag label="Up for grabs" tone="problem" />}
                      <Tag {...howFull(slot)} />
                    </View>
                  </View>
                ))}
              </Box>
            ))}
          </BoxGrid>
          {shown.off.length > 0 && (
            <ThemedText type="small" themeColor="textSecondary">
              Nothing on this day: {shown.off.map((c) => c.name).join(', ')}
            </ThemedText>
          )}
        </>
      )}
    </View>
  );
}

/** "4 lessons, 2 open times" */
function summary(slots: Slot[]) {
  const open = slots.filter((s) => s.status === 'open' && !s.placesTaken).length;
  const lessons = slots.length - open;
  return [lessons && `${lessons} lesson${lessons === 1 ? '' : 's'}`, open && `${open} open time${open === 1 ? '' : 's'}`].filter(Boolean).join(', ');
}

function howFull(slot: Slot): { label: string; tone: 'waiting' | 'done' | 'neutral' } {
  if (slot.status === 'confirmed') return { label: 'Booked', tone: 'done' };
  if (slot.status === 'pending') return { label: 'Not confirmed yet', tone: 'waiting' };
  return { label: slot.placesTaken ? '1 place left' : 'Open time', tone: 'neutral' };
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.four },
  pick: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: Spacing.three },
  arrows: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.four + Spacing.one },
  lesson: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  time: { flexShrink: 0 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
});
