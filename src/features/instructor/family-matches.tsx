import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/basics';
import { BoxGrid, Fact } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getFamilies, getInstructor, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { WEEKDAYS } from '@/features/availability/availability';
import { DayPicker, PersonCard, slotFits, slotsOn, TimeSlots, useFirstBusyDay, weekFromToday } from '@/features/availability/day-view';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { useProfilePhotos } from '@/features/profile/photo';
import { matchLevel } from '@/features/scheduling/matching';
import type { Family, Swimmer, Weekday } from '@/types/booking';

/** "Pat Morgan" -> "Morgan family". */
export function familyName(f: Family) {
  const last = f.guardianName.trim().split(/\s+/).pop();
  return last ? `${last} family` : 'Family';
}

/**
 * Families for an instructor, one day at a time: pick a day, then one card per
 * family with their kids and the times they're free that day. Times that fit
 * the instructor's own availability are filled in.
 */
export function FamilyMatches({ instructorId }: { instructorId: string }) {
  const { data: me } = useData(() => getInstructor(instructorId), [instructorId]);
  const { data: families } = useData(() => getFamilies());
  const { data: swimmers } = useData(() => getSwimmers());
  const photos = useProfilePhotos();
  const days = weekFromToday();
  const kidsOf = (f: Family) => (swimmers ?? []).filter((s) => s.familyId === f.id);
  const freeOn = (d: Weekday) =>
    (families ?? []).filter((f) => kidsOf(f).length > 0 && slotsOn(d, f.preferredTimes).length > 0);
  const [day, setDay] = useFirstBusyDay(days, (d) => freeOn(d).length, !!families && !!swimmers);

  if (!me || !families || !swimmers) return <ThemedText themeColor="textSecondary">Loading…</ThemedText>;

  const mine = me.availability ?? [];
  const dayName = WEEKDAYS.find((w) => w.value === day)!.long;
  const fitCount = (f: Family) => slotsOn(day, f.preferredTimes).filter((t) => slotFits(day, t, mine)).length;
  const list = freeOn(day).sort((a, b) => fitCount(b) - fitCount(a));
  // No family has posted any weekly times at all: one line instead of a row of zeros.
  const nonePosted = days.every((d) => freeOn(d).length === 0);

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
            value={day}
            onChange={setDay}
            countFor={(d) => freeOn(d).length}
            label="Families free each day"
            noun={['family', 'families']}
          />

          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.heading}>
            {list.length ? `${list.length} famil${list.length === 1 ? 'y' : 'ies'} free on ${dayName}` : `No families free on ${dayName}`}
          </ThemedText>

          <BoxGrid min={260}>
            {list.map((f) => (
              <View key={`${day}-${f.id}`} style={{ flex: 1 }}>
                <PersonCard name={familyName(f)} photo={photos[f.id]} about={`Parent: ${f.guardianName}`}>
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
