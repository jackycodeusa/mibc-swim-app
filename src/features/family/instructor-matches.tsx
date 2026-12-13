import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getFamily, getInstructors } from '@/data/api';
import { useData } from '@/data/use-data';
import { describeAvailability, sharedMinutes, sharedTimes } from '@/features/availability/availability';
import { MatchHeading, MatchRow } from '@/features/availability/match-row';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { useProfilePhotos } from '@/features/profile/photo';
import type { Instructor } from '@/types/booking';

/**
 * Instructors for a family: the ones free at the family's preferred times
 * first, then everyone else grayed out (outside your times, no times added
 * yet, or not taking new students).
 */
export function InstructorMatches({ familyId }: { familyId: string }) {
  const { data: family } = useData(() => getFamily(familyId), [familyId]);
  const { data: instructors } = useData(() => getInstructors());
  const photos = useProfilePhotos();
  if (!family || !instructors) return <ThemedText themeColor="textSecondary">Loading…</ThemedText>;

  const mine = family.preferredTimes ?? [];
  const rows = instructors.map((ins) => {
    const shared = sharedTimes(mine, ins.availability);
    return { ins, shared, match: ins.active && shared.length > 0 };
  });
  const fits = rows.filter((r) => r.match).sort((a, b) => sharedMinutes(b.shared) - sharedMinutes(a.shared));
  const others = rows.filter((r) => !r.match);

  const facts = (ins: Instructor) => [
    `${ins.levelsTaught.map((l) => LEVEL_LABEL[l]).join(', ')} · ages ${ins.preferredAges.min} to ${ins.preferredAges.max}`,
    ...(ins.bio ? [ins.bio] : []),
  ];
  const whyNot = (ins: Instructor) =>
    !ins.active
      ? 'Not taking new students'
      : !ins.availability?.length
        ? 'Hasn’t added their available times yet'
        : `Outside your times. Free ${describeAvailability(ins.availability).join(', ')}`;

  return (
    <View style={styles.list}>
      <ThemedText themeColor="textSecondary">
        {mine.length
          ? `Your times: ${describeAvailability(mine).join(', ')}. Instructors free then are at the top; the grayed-out ones don’t teach at those times.`
          : 'Add the days and times that work for you to see which instructors fit.'}{' '}
        <ThemedText type="linkPrimary" accessibilityRole="button" onPress={() => router.push('/setup')}>
          Change your times
        </ThemedText>
      </ThemedText>
      <MatchHeading title="Fits your times" count={fits.length} />
      {fits.length === 0 && (
        <ThemedText type="small" themeColor="textSecondary">
          No instructor is free at your times yet. Try adding more days, or ask any eligible instructor under Book a lesson.
        </ThemedText>
      )}
      {fits.map(({ ins, shared }) => (
        <MatchRow
          key={ins.id}
          name={ins.name}
          photo={photos[ins.id] ?? ins.photoUrl}
          lines={facts(ins)}
          match
          timesText={`Free when you are: ${describeAvailability(shared).join(', ')}`}
        />
      ))}
      <MatchHeading title="Outside your times" count={others.length} />
      {others.map(({ ins }) => (
        <MatchRow key={ins.id} name={ins.name} photo={photos[ins.id] ?? ins.photoUrl} lines={facts(ins)} match={false} timesText={whyNot(ins)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: Spacing.two },
});
