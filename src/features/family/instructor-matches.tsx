import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getFamily, getInstructors } from '@/data/api';
import { useData } from '@/data/use-data';
import { WEEKDAYS } from '@/features/availability/availability';
import { DayPicker, PersonCard, slotFits, slotsOn, TimeSlots, useFirstBusyDay, weekFromToday } from '@/features/availability/day-view';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { useProfilePhotos } from '@/features/profile/photo';
import type { Instructor, Weekday } from '@/types/booking';

export function coachName(name: string) {
  return /^coach\b/i.test(name) ? name : `Coach ${name}`;
}

/**
 * Instructors for a family, one day at a time: pick a day, then one card per
 * coach with the time slots they have free that day. Slots that also fit the
 * family's own times are filled in.
 */
export function InstructorMatches({ familyId }: { familyId: string }) {
  const { data: family } = useData(() => getFamily(familyId), [familyId]);
  const { data: instructors } = useData(() => getInstructors());
  const photos = useProfilePhotos();
  const days = weekFromToday();
  const active = (instructors ?? []).filter((i) => i.active);
  const freeOn = (d: Weekday) => active.filter((i) => slotsOn(d, i.availability).length > 0);
  const [day, setDay] = useFirstBusyDay(days, (d) => freeOn(d).length, !!instructors);

  if (!family || !instructors) return <ThemedText themeColor="textSecondary">Loading…</ThemedText>;

  const mine = family.preferredTimes ?? [];
  const dayName = WEEKDAYS.find((w) => w.value === day)!.long;
  const fitCount = (i: Instructor) => slotsOn(day, i.availability).filter((t) => slotFits(day, t, mine)).length;
  const coaches = freeOn(day).sort((a, b) => fitCount(b) - fitCount(a));

  return (
    <View style={styles.page}>
      <ThemedText themeColor="textSecondary">
        Pick a day to see which coaches are free and when.
        {mine.length ? ' Times that also work for you are highlighted.' : ''}{' '}
        <ThemedText type="linkPrimary" accessibilityRole="button" onPress={() => router.push('/setup')}>
          {mine.length ? 'Change your times' : 'Add your times'}
        </ThemedText>
      </ThemedText>

      <DayPicker days={days} value={day} onChange={setDay} countFor={(d) => freeOn(d).length} />

      <ThemedText type="smallBold" themeColor="textSecondary" style={styles.heading}>
        {coaches.length ? `${coaches.length} coach${coaches.length === 1 ? '' : 'es'} free on ${dayName}` : `No coaches free on ${dayName}`}
      </ThemedText>

      <View style={styles.grid}>
        {coaches.map((ins) => (
          <View key={`${day}-${ins.id}`} style={styles.cell}>
            <PersonCard
              name={coachName(ins.name)}
              photo={photos[ins.id] ?? ins.photoUrl}
              about={`${ins.levelsTaught.map((l) => LEVEL_LABEL[l]).join(', ')} · ages ${ins.preferredAges.min} to ${ins.preferredAges.max}`}>
              <TimeSlots times={slotsOn(day, ins.availability)} fits={mine.length ? (t) => slotFits(day, t, mine) : undefined} />
            </PersonCard>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: Spacing.three },
  heading: { textTransform: 'uppercase', letterSpacing: 0.6, fontSize: 12, marginTop: Spacing.one },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  cell: { flexGrow: 1, flexBasis: 300 },
});
