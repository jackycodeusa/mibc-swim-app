import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/basics';
import { BoxGrid, Fact } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getFamiliesFree, getInstructor } from '@/data/api';
import { usePhotoLookup } from '@/data/lookup';
import { useData } from '@/data/use-data';
import { WEEKDAYS } from '@/features/availability/availability';
import { DayPicker, PersonCard, slotFits, slotsOn, TimeSlots, weekFromToday } from '@/features/availability/day-view';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { familyName } from '@/features/directory/names';
import { matchLevel } from '@/features/scheduling/matching';
import type { Family, Swimmer, Weekday } from '@/types/booking';

const PAGE = 60;

/**
 * Families for an instructor, one day at a time: pick a day, then one card per
 * family with their kids and the times they're free that day. Times that fit
 * the instructor's own availability are filled in.
 */
export function FamilyMatches({ instructorId }: { instructorId: string }) {
  const { data: me } = useData(() => getInstructor(instructorId), [instructorId]);
  const photoOf = usePhotoLookup();
  const days = weekFromToday();
  const [picked, setPicked] = useState<Weekday>();
  const [limit, setLimit] = useState(PAGE);
  // Until they pick a day: the first one (from today) that has anyone free, so the page never opens empty.
  const { data: page } = useData(async () => {
    const first = await getFamiliesFree(picked ?? days[0], limit);
    const busy = picked ?? days.find((d) => first.counts[d]) ?? days[0];
    return { day: busy, limit, ...(busy === (picked ?? days[0]) ? first : await getFamiliesFree(busy, limit)) };
  }, [picked, days[0], limit]);

  if (!me || !page) return <ThemedText themeColor="textSecondary">Loading…</ThemedText>;

  const mine = me.availability ?? [];
  const { day, families: list } = page;
  const free = page.counts[day] ?? 0;
  const dayName = WEEKDAYS.find((w) => w.value === day)!.long;
  const kidsOf = (f: Family) => page.swimmers.filter((s) => s.familyId === f.id);
  // No family has posted any weekly times at all: one line instead of a row of zeros.
  const nonePosted = days.every((d) => !page.counts[d]);

  const kidLine = (s: Swimmer) => {
    const level = matchLevel(s);
    const tag =
      s.assignedInstructorId === instructorId ? ', your student' : s.onWaitlist ? ', on the waitlist' : '';
    return `Age ${s.age}, ${LEVEL_LABEL[level]}${tag}`;
  };

  return (
    <View style={styles.page}>
      <View style={styles.timesRow}>
        <Button variant="secondary" title={mine.length ? 'Change your times' : 'Add your times'} onPress={() => router.push('/setup')} />
        {!!mine.length && (
          <ThemedText type="small" themeColor="textSecondary" style={styles.timesHint}>
            Highlighted times also fit your schedule.
          </ThemedText>
        )}
      </View>

      {nonePosted ? (
        <ThemedText themeColor="textSecondary">No families have posted weekly times yet.</ThemedText>
      ) : (
        <>
          <DayPicker
            days={days}
            value={picked ?? day}
            onChange={(d) => {
              setPicked(d);
              setLimit(PAGE);
            }}
            countFor={(d) => page.counts[d] ?? 0}
            label="Families free each day"
            noun={['family', 'families']}
          />

          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.heading}>
            {free ? `${free} famil${free === 1 ? 'y' : 'ies'} free on ${dayName}` : `No families free on ${dayName}`}
          </ThemedText>

          <BoxGrid min={260} onMore={list.length < free && page.limit === limit ? () => setLimit(limit * 2) : undefined}>
            {list.map((f) => (
              <View key={`${day}-${f.id}`} style={{ flex: 1 }}>
                <PersonCard name={familyName(f)} photo={photoOf(f.id)} about={`Parent: ${f.guardianName}`}>
                  <View style={styles.kids}>
                    {kidsOf(f).map((s) => (
                      <View key={s.id} style={styles.kids}>
                        <Fact label={s.name.split(' ')[0]} value={kidLine(s)} />
                        {/* Only there for families you work with (the database leaves it out otherwise). */}
                        <Fact label="Notes" value={s.notes} />
                      </View>
                    ))}
                  </View>
                  <TimeSlots times={slotsOn(day, f.preferredTimes)} fits={mine.length ? (t) => slotFits(day, t, mine) : undefined} />
                </PersonCard>
              </View>
            ))}
          </BoxGrid>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: Spacing.three },
  heading: { marginTop: Spacing.one },
  timesRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.three },
  timesHint: { flexShrink: 1 },
  kids: { gap: Spacing.one },
});
