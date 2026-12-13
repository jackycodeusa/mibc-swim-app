import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getFamilies, getInstructor, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { describeAvailability, sharedMinutes, sharedTimes } from '@/features/availability/availability';
import { MatchHeading, MatchRow } from '@/features/availability/match-row';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { useProfilePhotos } from '@/features/profile/photo';
import { matchLevel } from '@/features/scheduling/matching';
import type { Family, Swimmer } from '@/types/booking';

/**
 * Swimmers for an instructor: the ones whose family's preferred times fit the
 * instructor's availability first, then everyone else grayed out.
 */
export function FamilyMatches({ instructorId }: { instructorId: string }) {
  const { data: me } = useData(() => getInstructor(instructorId), [instructorId]);
  const { data: families } = useData(() => getFamilies());
  const { data: swimmers } = useData(() => getSwimmers());
  const photos = useProfilePhotos();
  if (!me || !families || !swimmers) return <ThemedText themeColor="textSecondary">Loading…</ThemedText>;

  const mine = me.availability ?? [];
  const familyOf = (s: Swimmer) => families.find((f) => f.id === s.familyId);
  const rows = swimmers.map((s) => {
    const family = familyOf(s);
    const shared = sharedTimes(mine, family?.preferredTimes);
    return { s, family, shared, match: shared.length > 0 };
  });
  const fits = rows.filter((r) => r.match).sort((a, b) => sharedMinutes(b.shared) - sharedMinutes(a.shared));
  const others = rows.filter((r) => !r.match);

  const facts = (s: Swimmer, family?: Family) => {
    const level = matchLevel(s);
    const teaches = me.levelsTaught.includes(level) && s.age >= me.preferredAges.min && s.age <= me.preferredAges.max;
    return [
      `Age ${s.age} · ${LEVEL_LABEL[level]}${teaches ? ' · fits your ages and levels' : ''}`,
      `${family?.guardianName ?? 'Family'}${s.assignedInstructorId === instructorId ? ' · your student' : s.onWaitlist ? ' · on the waitlist' : ''}`,
    ];
  };
  const whyNot = (family?: Family) =>
    !family?.preferredTimes?.length
      ? 'Family hasn’t added their times yet'
      : `Outside your times. Free ${describeAvailability(family.preferredTimes).join(', ')}`;

  return (
    <View style={styles.list}>
      <ThemedText themeColor="textSecondary">
        {mine.length
          ? `Your times: ${describeAvailability(mine).join(', ')}. Swimmers whose families are free then are at the top; the grayed-out ones can’t make your times.`
          : 'Add your available times to see which swimmers fit.'}{' '}
        <ThemedText type="linkPrimary" accessibilityRole="button" onPress={() => router.push('/setup')}>
          Change your times
        </ThemedText>
      </ThemedText>
      <MatchHeading title="Fits your times" count={fits.length} />
      {fits.length === 0 && (
        <ThemedText type="small" themeColor="textSecondary">
          No family is free at your times yet. Adding more days helps.
        </ThemedText>
      )}
      {fits.map(({ s, family, shared }) => (
        <MatchRow
          key={s.id}
          name={s.name}
          photo={s.photoUrl ?? (family ? photos[family.id] : undefined)}
          lines={facts(s, family)}
          match
          timesText={`Free when you are: ${describeAvailability(shared).join(', ')}`}
        />
      ))}
      <MatchHeading title="Outside your times" count={others.length} />
      {others.map(({ s, family }) => (
        <MatchRow
          key={s.id}
          name={s.name}
          photo={s.photoUrl ?? (family ? photos[family.id] : undefined)}
          lines={facts(s, family)}
          match={false}
          timesText={whyNot(family)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: Spacing.two },
});
