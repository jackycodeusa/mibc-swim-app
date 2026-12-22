import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/basics';
import { BoxGrid, Fact, matchesSearch, SearchBox, SelectMenu } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getFamily, getInstructors, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { WEEKDAYS } from '@/features/availability/availability';
import { DayPicker, PersonCard, slotFits, slotsOn, TimeSlots, useFirstBusyDay, weekFromToday } from '@/features/availability/day-view';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { useProfilePhotos } from '@/features/profile/photo';
import { setupUnfinished } from '@/features/setup/checks';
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
export function InstructorMatches({
  familyId,
  openBy,
  onSeeTimes,
}: {
  familyId: string;
  /** How many open times each instructor has, by id. Undefined while loading. */
  openBy?: Map<string, number>;
  /** Opens Book a lesson showing this instructor's times. */
  onSeeTimes: (instructorId: string) => void;
}) {
  const { data: family } = useData(() => getFamily(familyId), [familyId]);
  const { data: instructors } = useData(() => getInstructors());
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const photos = useProfilePhotos();
  const days = weekFromToday();
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [query, setQuery] = useState('');
  const set = <K extends keyof Filters>(key: K) => (value: Filters[K]) => setFilters((f) => ({ ...f, [key]: value }));
  const fitsSwimmer = swimmers?.find((s) => s.id === filters.fits);
  const active = (instructors ?? []).filter(
    (i) =>
      i.active &&
      !setupUnfinished(i) &&
      matchesSearch(query, i.name) &&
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
  // Nobody has posted any weekly times at all (filters aside): one line instead of a row of zeros.
  const nonePosted = !instructors.some((i) => i.active && !setupUnfinished(i) && days.some((d) => slotsOn(d, i.availability).length > 0));

  return (
    <View style={styles.page}>
      <View style={styles.timesRow}>
        <Button variant="secondary" title={mine.length ? 'Change your times' : 'Add your times'} onPress={() => router.push({ pathname: '/setup', params: { part: 'times' } })} />
        {!!mine.length && (
          <ThemedText type="small" themeColor="textSecondary" style={styles.timesHint}>
            Highlighted times also work for you.
          </ThemedText>
        )}
      </View>

      <View style={styles.filterRow}>
        <View style={styles.searchCell}>
          <ThemedText type="smallBold">Search</ThemedText>
          <SearchBox value={query} onChange={setQuery} placeholder="Search by name" />
        </View>
        <View style={styles.filterCell}>
          <ThemedText type="smallBold">Gender</ThemedText>
          <SelectMenu
            title="Gender"
            options={[
              { value: 'any', label: 'Any' },
              { value: 'female', label: 'Female' },
              { value: 'male', label: 'Male' },
              { value: 'nonbinary', label: 'Nonbinary' },
            ]}
            value={filters.gender}
            onChange={set('gender')}
          />
        </View>
        <View style={styles.filterCell}>
          <ThemedText type="smallBold">Level</ThemedText>
          <SelectMenu
            title="Teaches this level"
            options={[{ value: 'any', label: 'Any level' }, ...(Object.keys(LEVEL_LABEL) as SwimLevel[]).map((l) => ({ value: l, label: LEVEL_LABEL[l] }))]}
            value={filters.level}
            onChange={set('level')}
          />
        </View>
        <View style={styles.filterCell}>
          <ThemedText type="smallBold">Experience</ThemedText>
          <SelectMenu
            title="Experience"
            options={[
              { value: 'any', label: 'Any' },
              { value: '2', label: '2+ years' },
              { value: '5', label: '5+ years' },
              { value: '10', label: '10+ years' },
            ]}
            value={filters.experience}
            onChange={set('experience')}
          />
        </View>
        {!!swimmers?.length && (
          <View style={styles.filterCell}>
            <ThemedText type="smallBold">Age range</ThemedText>
            <SelectMenu
              title="Age range"
              options={[
                { value: 'any', label: 'Any ages' },
                ...swimmers.map((s) => ({ value: s.id, label: `Teaches ${s.name.split(' ')[0]}’s age (${s.age})` })),
              ]}
              value={filters.fits}
              onChange={set('fits')}
            />
          </View>
        )}
      </View>
      {filterCount > 0 && (
        <ThemedText type="linkPrimary" accessibilityRole="button" onPress={() => setFilters(NO_FILTERS)}>
          Clear filters
        </ThemedText>
      )}

      {nonePosted ? (
        <ThemedText themeColor="textSecondary">No instructors have posted weekly times yet.</ThemedText>
      ) : (
        <>
          <DayPicker
            days={days}
            value={day}
            onChange={setDay}
            countFor={(d) => freeOn(d).length}
            label="Instructors free each day"
            noun={['instructor', 'instructors']}
          />

          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.heading}>
            {coaches.length
              ? `${coaches.length} instructor${coaches.length === 1 ? '' : 's'} free on ${dayName}`
              : query.trim() && active.length === 0
                ? `No instructors match “${query.trim()}”`
                : query.trim()
                  ? `No instructors matching “${query.trim()}” are free on ${dayName}`
                  : filterCount
                    ? `No instructors match your filters on ${dayName}`
                    : `No instructors free on ${dayName}`}
          </ThemedText>

          <BoxGrid min={260}>
            {coaches.map((ins) => (
              <View key={`${day}-${ins.id}`} style={{ flex: 1 }}>
                <PersonCard name={coachName(ins.name)} photo={photos[ins.id] ?? ins.photoUrl} about={GENDER_LABEL[ins.gender]}>
                  <View style={{ gap: Spacing.one }}>
                    <Fact label="Levels" value={ins.levelsTaught.map((l) => LEVEL_LABEL[l]).join(', ')} />
                    <Fact label="Ages" value={`${ins.preferredAges.min} to ${ins.preferredAges.max}`} />
                    <Fact label="Experience" value={`${ins.yearsExperience} year${ins.yearsExperience === 1 ? '' : 's'}`} />
                  </View>
                  <View style={styles.usual}>
                    <ThemedText type="small" themeColor="textSecondary">
                      Usually teaches on {dayName}s
                    </ThemedText>
                    <TimeSlots times={slotsOn(day, ins.availability)} fits={mine.length ? (t) => slotFits(day, t, mine) : undefined} />
                  </View>
                  <View style={{ flex: 1 }} />
                  {openBy &&
                    (openBy.get(ins.id) ? (
                      <Button
                        variant="secondary"
                        title={`See ${openBy.get(ins.id)} open time${openBy.get(ins.id) === 1 ? '' : 's'}`}
                        accessibilityLabel={`See open times with ${coachName(ins.name)}`}
                        onPress={() => onSeeTimes(ins.id)}
                      />
                    ) : (
                      <ThemedText type="small" themeColor="textSecondary">
                        No lesson times open to book right now.
                      </ThemedText>
                    ))}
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
  usual: { gap: Spacing.two },
  timesHint: { flexShrink: 1 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  // Search gets its own full-width line on a phone; the filters sit two to a row under it.
  searchCell: { flexGrow: 2, flexShrink: 1, flexBasis: 240, minWidth: 0, gap: Spacing.one },
  filterCell: { flexGrow: 1, flexShrink: 1, flexBasis: 130, minWidth: 0, gap: Spacing.one },
});
