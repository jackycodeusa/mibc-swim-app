import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, Section } from '@/components/basics';
import { RecordBoxes } from '@/components/record-boxes';
import { Box, BoxGrid, Fact } from '@/components/controls';
import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Type } from '@/constants/theme';
import { getInstructors, getLessonRecords, getRequests, getSlots, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { formatLongDate, pacificNow } from '@/features/calendar/dates';
import { isOver, LEVEL_LABEL } from '@/features/calendar/events';
import { useCalendarEvents } from '@/features/calendar/use-calendar-events';
import { bookedSince, bookingCovers } from '@/features/lesson-records/slips';
import { occurrences } from '@/features/scheduling/series';
import { Tag } from '@/features/vouchers/tag';
import { useNow } from '@/hooks/use-now';

/**
 * One card per child: age, level, instructor and lessons, with a link to edit
 * their details. "Lessons" counts booked (paid) lesson dates: the ones already
 * taken and the ones still coming up.
 */
export function MySwimmers({ familyId }: { familyId: string }) {
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const { data: instructors } = useData(() => getInstructors());
  const { data: requests } = useData(() => getRequests({ familyId }), [familyId]);
  const booked = (requests ?? []).flatMap((r) => (r.status === 'confirmed' && r.slotId ? [r.slotId] : [])).join();
  const { data: slots } = useData(() => (requests ? getSlots({ ids: booked ? booked.split(',') : [] }) : Promise.resolve(undefined)), [!requests, booked]);
  const nowKey = pacificNow();
  /** Booked lesson dates for a swimmer, split into taken and coming up. */
  const lessonsOf = (swimmerId: string) => {
    const dates = (requests ?? [])
      .filter((r) => r.swimmerId === swimmerId && r.status === 'confirmed')
      .flatMap((r) => {
        const slot = slots?.find((s) => s.id === r.slotId);
        // Only the dates the booking covers, not weeks of the series before it.
        const since = bookedSince(r);
        return slot ? occurrences(slot).map((o) => o.start).filter((d) => d.slice(0, 19) >= since) : [];
      });
    const taken = dates.filter((d) => d <= nowKey).length;
    return { taken, upcoming: dates.length - taken };
  };
  return (
    <Section>
      {!swimmers && (
        <ThemedText type="small" themeColor="textSecondary">
          Loading…
        </ThemedText>
      )}
      {swimmers && swimmers.length === 0 && <EmptyState
          title="No swimmers yet."
          hint="Add your swimmer to start booking."
          action={{ label: 'Add a swimmer', onPress: () => router.push('/setup') }}
        />}
      <BoxGrid min={320}>
        {swimmers?.map((s) => {
          const level = s.assessedLevel ?? s.parentEstimatedLevel;
          const coach = instructors?.find((i) => i.id === s.assignedInstructorId)?.name;
          const lessons = requests && slots ? lessonsOf(s.id) : undefined;
          return (
            <Box key={s.id}>
              <View style={styles.top}>
                <Avatar photo={s.photoUrl} size={48} name={s.name} label={`${s.name}'s picture`} />
                <View style={{ flex: 1 }}>
                  <ThemedText style={Type.cardTitle}>{s.name}</ThemedText>
                  <View style={styles.tags}>
                    <Tag label={LEVEL_LABEL[level] ?? level} tone="neutral" />
                    {s.onWaitlist && <Tag label="On the waitlist" tone="waiting" />}
                  </View>
                </View>
              </View>
              <View style={styles.facts}>
                <Fact label="Age" value={s.age} />
                <Fact label="Pronouns" value={s.pronouns} />
                <Fact label="Instructor" value={coach ?? 'Not assigned yet'} />
                <Fact
                  label="Lessons"
                  value={lessons ? `${lessons.taken} taken, ${lessons.upcoming} coming up` : '…'}
                />
              </View>
              <View style={{ flex: 1 }} />
              <Button
                title="Edit details"
                accessibilityLabel={`Edit details for ${s.name.split(' ')[0]}`}
                variant="secondary"
                onPress={() => router.push({ pathname: '/family/student', params: { swimmerId: s.id } })}
              />
            </Box>
          );
        })}
      </BoxGrid>
    </Section>
  );
}

/** Every lesson this family has finished: the ones still to be written up, then the rest, newest first, with skills and notes. */
export function PastLessons({ familyId }: { familyId: string }) {
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const { data: instructors } = useData(() => getInstructors());
  const { data: records } = useData(() => getLessonRecords({ familyId }), [familyId]);
  const list = [...(records ?? [])].sort((a, b) => b.lessonAt.localeCompare(a.lessonAt));
  const name = (id: string) => swimmers?.find((s) => s.id === id)?.name.split(' ')[0] ?? 'Swimmer';
  const coach = (id?: string) => instructors?.find((i) => i.id === id)?.name ?? 'Instructor';
  // Finished, but the instructor hasn't written it up yet: it's off the home screen, so it shows here.
  const { events } = useCalendarEvents('family', familyId);
  const now = useNow();
  const written = new Set(list.map((x) => `${x.requestId}@${x.lessonAt}`));
  const unwritten = !records
    ? []
    : events
        .filter((e) => e.kind === 'booked' && isOver(e, now))
        .flatMap((e) => e.requests.filter((r) => r.status === 'confirmed' && r.familyId === familyId).map((request) => ({ e, request })))
        .filter(({ e, request }) => bookingCovers(request, e.start) && !written.has(`${request.id}@${e.start}`))
        .sort((a, b) => b.e.start.localeCompare(a.e.start));
  return (
    <Section>
      {unwritten.length > 0 && (
        <RecordBoxes
          label="Lessons your instructor hasn’t written up yet"
          rows={unwritten}
          rowKey={({ e, request }) => `${request.id}@${e.start}`}
          rowName={({ e, request }) => `${name(request.swimmerId)}, ${formatLongDate(e.start)}`}
          fields={[
            { title: 'Swimmer', cell: ({ request }) => name(request.swimmerId) },
            { title: 'Date', cell: ({ e }) => `${formatLongDate(e.start)}\n${e.lengthMinutes} minutes` },
            { title: 'Instructor', cell: ({ e }) => e.instructor?.name ?? 'Instructor' },
            { title: 'Skills and notes', cell: () => 'Your instructor hasn’t written this one up yet.' },
            { title: 'Status', corner: true, cell: () => <Tag label="Done" tone="neutral" /> },
          ]}
        />
      )}
      {records && list.length === 0 && unwritten.length === 0 && (
        <EmptyState title="No lessons yet." hint="After each lesson your instructor writes up the skills and notes, and they show here." />
      )}
      {list.length > 0 && (
        <RecordBoxes
          label="Previous lessons"
          rows={list}
          rowKey={(x) => x.id}
          rowName={(x) => `${name(x.swimmerId)}, ${formatLongDate(x.lessonAt)}`}
          fields={[
            { title: 'Swimmer', cell: (x) => name(x.swimmerId) },
            { title: 'Date', cell: (x) => `${formatLongDate(x.lessonAt)}\n${x.lengthMinutes} minutes` },
            { title: 'Instructor', cell: (x) => coach(x.instructorId) },
            { title: 'Level', cell: (x) => (x.attendance === 'no-show' ? 'Didn’t come' : LEVEL_LABEL[x.levelWorkedOn]) },
            { title: 'Skills and notes', cell: (x) => [x.skills.join(', '), x.notes && `“${x.notes}”`].filter(Boolean).join('\n') },
            {
              title: 'Status',
              corner: true,
              cell: (x) =>
                x.signedAt ? (
                  <Tag label="Signed" tone="done" />
                ) : (
                  <Button title="Sign" onPress={() => router.push({ pathname: '/family/sign-lesson', params: { recordId: x.id } })} />
                ),
            },
          ]}
        />
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  tags: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap', marginTop: Spacing.one },
  facts: { gap: Spacing.one },
});
