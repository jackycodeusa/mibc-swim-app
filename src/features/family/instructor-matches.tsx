import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getFamily, getInstructors, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { WEEKDAYS } from '@/features/availability/availability';
import { DayPicker, PersonCard, slotFits, slotsOn, TimeSlots, useFirstBusyDay, weekFromToday } from '@/features/availability/day-view';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { Chips } from '@/features/lesson-records/chips';
import { useProfilePhotos } from '@/features/profile/photo';
import { useTheme } from '@/hooks/use-theme';
import type { Gender, Instructor, SwimLevel, Weekday } from '@/types/booking';

const GENDER_LABEL: Record<Gender, string> = { female: 'Female', male: 'Male', nonbinary: 'Nonbinary', unspecified: '' };

interface Filters {
  gender: Gender | 'any';
  level: SwimLevel | 'any';
  experience: 'any' | '2' | '5' | '10';
  /** A swimmer id: only coaches whose preferred ages include that swimmer. */
  fits: string;
}
const NO_FILTERS: Filters = { gender: 'any', level: 'any', experience: 'any', fits: 'any' };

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
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const photos = useProfilePhotos();
  const theme = useTheme();
  const days = weekFromToday();
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const set = <K extends keyof Filters>(key: K) => (value: Filters[K]) => setFilters((f) => ({ ...f, [key]: value }));
  const fitsSwimmer = swimmers?.find((s) => s.id === filters.fits);
  const active = (instructors ?? []).filter(
    (i) =>
      i.active &&
      (filters.gender === 'any' || i.gender === filters.gender) &&
      (filters.level === 'any' || i.levelsTaught.includes(filters.level)) &&
      (filters.experience === 'any' || i.yearsExperience >= Number(filters.experience)) &&
      (!fitsSwimmer || (fitsSwimmer.age >= i.preferredAges.min && fitsSwimmer.age <= i.preferredAges.max)),
  );
  const filterCount = (Object.keys(filters) as (keyof Filters)[]).filter((k) => filters[k] !== 'any').length;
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

      <ThemedText type="linkPrimary" accessibilityRole="button" onPress={() => setShowFilters(!showFilters)}>
        {showFilters ? 'Hide filters' : `Filter instructors${filterCount ? ` (${filterCount} on)` : ''}`}
      </ThemedText>
      {showFilters && (
        <Animated.View entering={FadeIn.duration(180)} style={[styles.filters, { borderColor: theme.backgroundSelected, backgroundColor: theme.background }]}>
          <ThemedText type="smallBold">Gender</ThemedText>
          <Chips
            options={[
              { value: 'any', label: 'Any' },
              { value: 'female', label: 'Female' },
              { value: 'male', label: 'Male' },
              { value: 'nonbinary', label: 'Nonbinary' },
            ]}
            value={filters.gender}
            onChange={set('gender')}
          />
          <ThemedText type="smallBold">Teaches this level</ThemedText>
          <Chips
            options={[{ value: 'any', label: 'Any level' }, ...(Object.keys(LEVEL_LABEL) as SwimLevel[]).map((l) => ({ value: l, label: LEVEL_LABEL[l] }))]}
            value={filters.level}
            onChange={set('level')}
          />
          <ThemedText type="smallBold">Experience</ThemedText>
          <Chips
            options={[
              { value: 'any', label: 'Any' },
              { value: '2', label: '2+ years' },
              { value: '5', label: '5+ years' },
              { value: '10', label: '10+ years' },
            ]}
            value={filters.experience}
            onChange={set('experience')}
          />
          {!!swimmers?.length && (
            <>
              <ThemedText type="smallBold">Age range</ThemedText>
              <Chips
                options={[
                  { value: 'any', label: 'Any ages' },
                  ...swimmers.map((s) => ({ value: s.id, label: `Teaches ${s.name.split(' ')[0]}’s age (${s.age})` })),
                ]}
                value={filters.fits}
                onChange={set('fits')}
              />
            </>
          )}
          {filterCount > 0 && (
            <ThemedText type="linkPrimary" accessibilityRole="button" onPress={() => setFilters(NO_FILTERS)}>
              Clear filters
            </ThemedText>
          )}
        </Animated.View>
      )}

      <DayPicker days={days} value={day} onChange={setDay} countFor={(d) => freeOn(d).length} />

      <ThemedText type="smallBold" themeColor="textSecondary" style={styles.heading}>
        {coaches.length
          ? `${coaches.length} coach${coaches.length === 1 ? '' : 'es'} free on ${dayName}`
          : filterCount
            ? `No coaches match your filters on ${dayName}`
            : `No coaches free on ${dayName}`}
      </ThemedText>

      <View style={styles.grid}>
        {coaches.map((ins) => (
          <Animated.View key={`${day}-${ins.id}`} style={styles.cell} entering={FadeIn.duration(200)} layout={LinearTransition}>
            <PersonCard
              name={coachName(ins.name)}
              photo={photos[ins.id] ?? ins.photoUrl}
              about={[
                ins.levelsTaught.map((l) => LEVEL_LABEL[l]).join(', '),
                `ages ${ins.preferredAges.min} to ${ins.preferredAges.max}`,
                `${ins.yearsExperience} year${ins.yearsExperience === 1 ? '' : 's'} teaching`,
                GENDER_LABEL[ins.gender],
              ]
                .filter(Boolean)
                .join(' · ')}>
              <TimeSlots times={slotsOn(day, ins.availability)} fits={mine.length ? (t) => slotFits(day, t, mine) : undefined} />
            </PersonCard>
          </Animated.View>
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
  filters: { gap: Spacing.two, borderWidth: 1, borderRadius: 18, padding: Spacing.three },
});
