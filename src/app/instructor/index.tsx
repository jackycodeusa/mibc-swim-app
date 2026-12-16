import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Button,
  Disclosure,
  EmptyState,
  formatWhen,
  greeting,
  PageTop,
  Screen,
  StatRow,
  StatTile,
  StatusPill,
} from '@/components/basics';
import { Box, BoxGrid, Fact } from '@/components/controls';
import { TabPanel } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { useSection } from '@/components/sidebar';
import { cancelSlot, getInstructor, getRequests, getSlots, getSwimmers } from '@/data/api';
import { SAMPLE_INSTRUCTOR_ID } from '@/data/session';
import { useData } from '@/data/use-data';
import { InstructorPoints } from '@/features/points/points';
import { Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { formatLongDate, formatShortTime, lessonStarted } from '@/features/calendar/dates';
import { EventCalendar } from '@/features/calendar/event-calendar';
import { EVENT_KINDS, type CalendarEvent } from '@/features/calendar/events';
import { useCalendarEvents } from '@/features/calendar/use-calendar-events';
import { openInGoogleCalendar } from '@/features/google/calendar-link';
import { FamilyDirectory } from '@/features/directory/directory';
import { FamilyMatches } from '@/features/instructor/family-matches';
import { NewSlips, SavedSlips, SubmittedSlips } from '@/features/lesson-records/slip-lists';
import { INSTRUCTOR_SECTIONS, type InstructorSection } from '@/features/navigation/role-nav';
import { OpenRequests } from '@/features/instructor/open-requests';
import { WeeklySeries } from '@/features/instructor/weekly-series';
import { CoachVoucher } from '@/features/vouchers/coach-voucher';
import { LessonStrip } from '@/features/calendar/lesson-strip';
import { InstructorNotes } from '@/features/notes/notes';
import { TradeBoard } from '@/features/trades/trade-board';

/**
 * Instructor home. The sidebar picks the section: the calendar of lesson times
 * (click one to see who is enrolled), weekly lessons, the slip system (new,
 * saved and submitted slips, and turning them in for pay), and families.
 */
export default function InstructorHome() {
  const session = useSession();
  const instructorId = session?.role === 'instructor' ? session.accountId : SAMPLE_INSTRUCTOR_ID;
  const { data: me } = useData(() => getInstructor(instructorId), [instructorId]);
  const { events, loading, loaded } = useCalendarEvents('instructor', instructorId);
  const { data: myRequests } = useData(() => getRequests({ instructorId }), [instructorId]);
  const { data: mySlots } = useData(() => getSlots({ instructorId }), [instructorId]);
  const { data: swimmers } = useData(() => getSwimmers());
  const tab = useSection<InstructorSection>('schedule', INSTRUCTOR_SECTIONS);

  // Count lessons by slot (a weekly series is one lesson time, not one per week).
  const count = (kind: CalendarEvent['kind']) =>
    loaded ? new Set(events.filter((e) => e.kind === kind).map((e) => e.slot.id)).size : '…';
  const requests = myRequests ?? [];
  const slotOf = (id?: string) => mySlots?.find((s) => s.id === id);

  return (
    <Screen wide>
      {tab === 'schedule' && (
        <>
          <PageTop
            display
            title={greeting(me?.name.replace(/^Coach\s+/i, '').split(' ')[0])}
            subtitle="Your lesson times and who is booked into them."
            action={<Button title="Open a time slot" onPress={() => router.push('/instructor/slot-editor')} />}
          />
          <StatRow>
            <StatTile value={count('booked')} label="Booked lessons" color={EVENT_KINDS.booked.color} />
            <StatTile value={count('pending')} label="Waiting for a manager" color={EVENT_KINDS.pending.color} />
            <StatTile value={count('open')} label="Open times" color={EVENT_KINDS.open.color} />
          </StatRow>
          <LessonStrip events={events} who="swimmer" />
        </>
      )}

      <TabPanel index={INSTRUCTOR_SECTIONS.findIndex((s) => s.key === tab)}>
        {tab === 'families' || tab === 'search-families' ? (
          <>
            <FamilyMatches instructorId={instructorId} />
            <Disclosure title="Search all families">
              <FamilyDirectory />
            </Disclosure>
          </>
        ) : tab === 'points' ? (
          <InstructorPoints instructorId={instructorId} />
        ) : tab === 'trades' ? (
          <TradeBoard instructorId={instructorId} />
        ) : tab === 'feedback' ? (
          <InstructorNotes instructorId={instructorId} />
        ) : tab === 'voucher' ? (
          <CoachVoucher instructorId={instructorId} />
        ) : tab === 'weekly' ? (
          <WeeklySeries instructorId={instructorId} />
        ) : tab === 'new-slip' ? (
          <NewSlips instructorId={instructorId} />
        ) : tab === 'saved-slips' ? (
          <SavedSlips instructorId={instructorId} />
        ) : tab === 'submitted-slips' ? (
          <SubmittedSlips instructorId={instructorId} />
        ) : tab === 'requests' ? (
          <>
            {requests.length === 0 && (
              <EmptyState title="No requests yet." hint="When a family asks for one of your lessons it shows up here." />
            )}
            <BoxGrid min={250}>
              {requests.map((r) => {
                const slot = slotOf(r.slotId);
                return (
                  <Box key={r.id}>
                    <View style={{ flexDirection: 'row', gap: Spacing.two, alignItems: 'flex-start' }}>
                      <ThemedText type="smallBold" style={{ flex: 1 }}>
                        {swimmers?.find((s) => s.id === r.swimmerId)?.name ?? 'Swimmer'}
                      </ThemedText>
                      <StatusPill status={r.status} />
                    </View>
                    <Fact label="When" value={slot ? formatWhen(slot.start) : 'No set time'} />
                    <Fact label="Lesson" value={`${r.lengthMinutes} min ${r.lessonType === 'semi-private' ? 'semi-private' : 'private'}`} />
                    <Fact label="Repeats" value={r.bookingType === 'recurring' ? 'Every week' : 'One time'} />
                    <Fact label="From" value={r.offerId ? 'A manager’s offer' : r.pickedUpAt ? 'You picked this up' : ''} />
                    <Fact label="Notes" value={swimmers?.find((s) => s.id === r.swimmerId)?.notes} />
                  </Box>
                );
              })}
            </BoxGrid>
            <View style={{ marginTop: Spacing.four }}>
              <OpenRequests instructorId={instructorId} />
            </View>
          </>
        ) : (
          <EventCalendar
            events={events}
            loading={loading}
            showPeople={() => true}
            actions={(e, close) => <InstructorActions event={e} close={close} />}
          />
        )}
      </TabPanel>
    </Screen>
  );
}

function InstructorActions({ event, close }: { event: CalendarEvent; close: () => void }) {
  const [busy, setBusy] = useState(false);
  const { data: swimmers } = useData(() => getSwimmers());
  const paid = event.requests.filter((r) => r.status === 'confirmed');
  const nameOf = (id: string) => swimmers?.find((s) => s.id === id)?.name.split(' ')[0] ?? 'swimmer';
  if (paid.length > 0) {
    // A slip is for a lesson that happened: it opens once the lesson starts.
    const started = lessonStarted(event.start);
    return (
      <>
        {!started && (
          <ThemedText type="small" themeColor="textSecondary">
            You can fill out the lesson slip once the lesson starts ({formatLongDate(event.start)}, {formatShortTime(event.start)}).
          </ThemedText>
        )}
        {started && paid.map((r) => (
          <Button
            key={r.id}
            title={paid.length > 1 ? `Lesson slip for ${nameOf(r.swimmerId)}` : 'Fill out lesson slip'}
            onPress={() => {
              close();
              // Let the details panel finish closing before the next screen opens.
              setTimeout(
                () =>
                  router.push({ pathname: '/instructor/lesson-record', params: { requestId: r.id, lessonAt: event.start } }),
                300,
              );
            }}
          />
        ))}
        <Button title="Add to Google Calendar" variant="secondary" onPress={() => openInGoogleCalendar(event, true)} />
      </>
    );
  }
  if (event.kind !== 'open') return null;
  return (
    <Button
      title={busy ? 'Cancelling…' : 'Cancel this open time'}
      variant="secondary"
      disabled={busy}
      onPress={async () => {
        setBusy(true);
        try {
          await cancelSlot(event.slot.id);
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}
