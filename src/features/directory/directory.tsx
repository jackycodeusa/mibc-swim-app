import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DataTable } from '@/components/data-table';
import { Box, BoxGrid, Fact, matchesSearch, SEARCH_WIDTH, SearchBox, SelectMenu } from '@/components/controls';
import { EmptyState } from '@/components/basics';
import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Type } from '@/constants/theme';
import { getFamilies, getInstructors, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { describeAvailability, WEEKDAYS } from '@/features/availability/availability';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { useProfilePhotos } from '@/features/profile/photo';
import { ConfirmMembership } from '@/features/members/confirm-membership';
import { RemoveFamily } from '@/features/members/remove-family';
import { ResetPassword } from '@/features/members/reset-password';
import { familySetupUnfinished, setupUnfinished } from '@/features/setup/checks';
import { Tag } from '@/features/vouchers/tag';
import type { AvailabilityWindow, Family, Swimmer, Weekday } from '@/types/booking';

type DayFilter = Weekday | 'any';

const DAY_OPTIONS: { value: DayFilter; label: string }[] = [
  { value: 'any', label: 'Any day' },
  ...WEEKDAYS.map((d) => ({ value: d.value as DayFilter, label: d.long })),
];

const GENDER_LABEL: Record<string, string> = { female: 'Female', male: 'Male', nonbinary: 'Nonbinary' };

const freeOn = (day: DayFilter, windows?: AvailabilityWindow[]) => day === 'any' || !!windows?.some((w) => w.weekday === day);

/** "Morgan family" from "Pat Morgan". */
export function familyName(f: Family) {
  const last = f.guardianName.trim().split(/\s+/).pop();
  // An account that hasn't been set up is named "New Family": don't say "Family family".
  return last && !/^family$/i.test(last) ? `${last} family` : last ? f.guardianName.trim() : 'Family';
}

/** Search box, a day filter and the result count, in one row. */
function SearchBar({
  query,
  setQuery,
  day,
  setDay,
  placeholder,
  count,
  noun,
}: {
  query: string;
  setQuery: (q: string) => void;
  day: DayFilter;
  setDay: (d: DayFilter) => void;
  placeholder: string;
  count: number;
  noun: [string, string];
}) {
  return (
    <View style={styles.bar}>
      <View style={styles.barSearch}>
        <SearchBox value={query} onChange={setQuery} placeholder={placeholder} />
      </View>
      <View style={styles.barDay}>
        <SelectMenu title="Free on" options={DAY_OPTIONS} value={day} onChange={setDay} />
      </View>
      <ThemedText type="smallBold" style={styles.count}>
        {count} {count === 1 ? noun[0] : noun[1]}
      </ThemedText>
    </View>
  );
}

/** Weekly times, one per line. */
function timesText(windows: AvailabilityWindow[] | undefined, day: DayFilter) {
  const lines = describeAvailability(day === 'any' ? windows : windows?.filter((w) => w.weekday === day));
  return lines.length ? lines.join('\n') : 'No times added yet';
}

/**
 * Every family, searchable by name, member ID or swimmer, with the times
 * they're free. Managers also see contact details and each child underneath.
 */
export function FamilyDirectory({ forManager }: { forManager?: boolean }) {
  const { data: families } = useData(() => getFamilies());
  const { data: swimmers } = useData(() => getSwimmers());
  const { data: instructors } = useData(() => getInstructors());
  const [query, setQuery] = useState('');
  const [day, setDay] = useState<DayFilter>('any');
  if (!families) {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        Loading…
      </ThemedText>
    );
  }

  const kidsOf = (f: Family) => (swimmers ?? []).filter((s) => s.familyId === f.id);
  const shown = families
    .filter((f) => forManager || !familySetupUnfinished(f))
    // Deleted or removed families stay in the records without names; they're listed under Deleted accounts.
    .filter((f) => !f.memberId.startsWith('deleted-'))
    .filter((f) => freeOn(day, f.preferredTimes))
    .filter((f) =>
      matchesSearch(query, f.guardianName, f.memberId, familyName(f), f.email, ...kidsOf(f).map((s) => s.name)),
    )
    // Managers: new sign-ups waiting for a confirmed membership come first.
    .sort(
      (a, b) =>
        (forManager ? Number(a.membershipConfirmed) - Number(b.membershipConfirmed) : 0) ||
        familyName(a).localeCompare(familyName(b)),
    );
  const coach = (s: Swimmer) => instructors?.find((i) => i.id === s.assignedInstructorId)?.name;

  return (
    <View style={styles.page}>
      <SearchBar
        query={query}
        setQuery={setQuery}
        day={day}
        setDay={setDay}
        placeholder="Search families or swimmers"
        count={shown.length}
        noun={['family', 'families']}
      />
      {shown.length > 0 && (
        <DataTable
          label="Families"
          rows={shown}
          rowKey={(f) => f.id}
          rowName={familyName}
          startOpen={(f) => !!forManager && !f.membershipConfirmed}
          columns={[
            { title: 'Family', flex: 1.4, cell: familyName },
            { title: 'Parent', flex: 1.2, cell: (f) => f.guardianName },
            { title: 'Member ID', cell: (f) => f.memberId },
            { title: 'Swimmers', flex: 1.4, cell: (f) => kidsOf(f).map((s) => s.name.split(' ')[0]).join(', ') },
            ...(forManager ? [{ title: 'Phone', flex: 1.1, cell: (f: Family) => f.phone ?? '' }] : []),
            {
              title: 'Status',
              width: forManager ? 170 : 140,
              corner: true,
              cell: (f) =>
                forManager && !f.membershipConfirmed ? (
                  <Tag label="Membership not confirmed" tone="waiting" />
                ) : familySetupUnfinished(f) ? (
                  <Tag label="Setup not finished" tone="waiting" />
                ) : null,
            },
          ]}
          detail={(f) => (
            <>
              {forManager && !f.membershipConfirmed && (
                <ConfirmMembership familyId={f.id} name={familyName(f)} memberId={f.memberId} />
              )}
              <View style={styles.details}>
                <View style={styles.detailCol}>
                  <ThemedText type="smallBold">Contact</ThemedText>
                  {forManager && <Fact label="Email" value={f.email} />}
                  <Fact label="Free" value={timesText(f.preferredTimes, day)} />
                </View>
                {kidsOf(f).map((s) => {
                  const level = s.assessedLevel ?? s.parentEstimatedLevel;
                  return (
                    <View key={s.id} style={styles.detailCol}>
                      <ThemedText type="smallBold">{s.name}</ThemedText>
                      <Fact label="Age" value={s.age} />
                      <Fact label="Level" value={LEVEL_LABEL[level] ?? level} />
                      {/* Allergies, medical needs: instructors get it only for families they work with. */}
                      <Fact label="Notes" value={s.notes} />
                      {forManager && <Fact label="Instructor" value={coach(s) ?? 'Not assigned'} />}
                      {forManager && s.onWaitlist && <Fact label="Status" value="On the waitlist" />}
                    </View>
                  );
                })}
              </View>
              {forManager && (
                <View style={styles.actions}>
                  <ResetPassword accountId={f.id} name={familyName(f)} />
                  <RemoveFamily familyId={f.id} name={familyName(f)} />
                </View>
              )}
            </>
          )}
        />
      )}
      {shown.length === 0 && (
        <EmptyState title="No families match." hint="Try another name or day." />
      )}
    </View>
  );
}

/** Every active instructor, searchable by name or level, with their weekly times. */
export function InstructorDirectory({ forManager }: { forManager?: boolean }) {
  const { data: instructors } = useData(() => getInstructors());
  const photos = useProfilePhotos();
  const [query, setQuery] = useState('');
  const [day, setDay] = useState<DayFilter>('any');
  if (!instructors) {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        Loading…
      </ThemedText>
    );
  }

  const shown = instructors
    .filter((i) => forManager || (i.active && !setupUnfinished(i)))
    .filter((i) => freeOn(day, i.availability))
    .filter((i) => matchesSearch(query, i.name, i.title, GENDER_LABEL[i.gender], ...i.levelsTaught.map((l) => LEVEL_LABEL[l])));

  return (
    <View style={styles.page}>
      <SearchBar
        query={query}
        setQuery={setQuery}
        day={day}
        setDay={setDay}
        placeholder="Search instructors or levels"
        count={shown.length}
        noun={['instructor', 'instructors']}
      />
      <BoxGrid min={270}>
        {shown.map((i) => (
          <Box key={i.id}>
            <View style={styles.head}>
              <Avatar photo={photos[i.id] ?? i.photoUrl} size={44} name={i.name} label={i.name} />
              <View style={{ flex: 1 }}>
                <ThemedText style={Type.cardTitle}>
                  {i.name}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {i.title ?? GENDER_LABEL[i.gender] ?? 'Instructor'}
                </ThemedText>
              </View>
            </View>
            {forManager && setupUnfinished(i) ? (
              <Tag label="Setup not finished" tone="waiting" />
            ) : (
              forManager && !i.active && <Tag label="Inactive" tone="neutral" />
            )}
            <Fact label="Levels" value={i.levelsTaught.map((l) => LEVEL_LABEL[l]).join(', ')} />
            <Fact label="Ages" value={`${i.preferredAges.min} to ${i.preferredAges.max}`} />
            <Fact label="Experience" value={`${i.yearsExperience} year${i.yearsExperience === 1 ? '' : 's'}`} />
            {i.title && <Fact label="Gender" value={GENDER_LABEL[i.gender]} />}
            <Fact label="Free" value={timesText(i.availability, day)} />
          </Box>
        ))}
      </BoxGrid>
      {shown.length === 0 && (
        <EmptyState
          title={query.trim() ? `No instructors match “${query.trim()}”.` : 'No instructors are free that day.'}
          hint={query.trim() ? 'Try another name or day.' : 'Try another day.'}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: Spacing.three },
  bar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.three },
  barSearch: { flexGrow: 2, flexShrink: 1, flexBasis: 240, minWidth: 0, maxWidth: SEARCH_WIDTH },
  barDay: { flexGrow: 1, flexBasis: 160, maxWidth: 180 },
  count: { marginLeft: 'auto', fontWeight: 400 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two + Spacing.one, marginBottom: Spacing.one },
  details: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.five, rowGap: Spacing.three },
  detailCol: { flexGrow: 1, flexShrink: 1, flexBasis: 260, maxWidth: 420, gap: Spacing.half },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', columnGap: Spacing.two },
});
