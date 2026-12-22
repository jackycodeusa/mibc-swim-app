import { router } from 'expo-router';

import {
  Button,
  Disclosure,
  EmptyState,
  formatWhen,
  PageTop,
  Screen,
  Section,
  StatRow,
  StatTile,
  StatusPill,
} from '@/components/basics';
import { DataTable } from '@/components/data-table';
import { TabPanel } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { useSection } from '@/components/sidebar';
import { getRequests, getSlots, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { InstructorPoints } from '@/features/points/points';
import { useSession } from '@/features/auth/session';
import { CancelLessonForEveryone } from '@/features/calendar/cancel-lesson';
import { CancelOpenTime } from '@/features/calendar/cancel-open-time';
import { formatLongDate, formatShortTime, lessonStarted, pacificNow } from '@/features/calendar/dates';
import { EventCalendar } from '@/features/calendar/event-calendar';
import { type CalendarEvent } from '@/features/calendar/events';
import { useCalendarEvents } from '@/features/calendar/use-calendar-events';
import { openInGoogleCalendar } from '@/features/google/calendar-link';
import { FamilyDirectory } from '@/features/directory/directory';
import { FamilyMatches } from '@/features/instructor/family-matches';
import { NewSlips, SavedSlips, SubmittedSlips } from '@/features/lesson-records/slip-lists';
import { openSection } from '@/features/navigation/go';
import { splitRequests, type TimedRequest } from '@/features/scheduling/request-timing';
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
  const instructorId = session?.accountId ?? '';
  const { events, loading, loaded } = useCalendarEvents('instructor', instructorId);
  const { data: myRequests } = useData(() => getRequests({ instructorId }), [instructorId]);
  const { data: mySlots } = useData(() => getSlots({ instructorId }), [instructorId]);
  const { data: swimmers } = useData(() => getSwimmers());
  const tab = useSection<InstructorSection>('schedule', INSTRUCTOR_SECTIONS);

  // Count lessons by slot (a weekly series is one lesson time, not one per week).
  const count = (kind: CalendarEvent['kind']) =>
    loaded ? new Set(events.filter((e) => e.kind === kind).map((e) => e.slot.id)).size : '…';
  const requests = myRequests ?? [];
  const { ahead, over } = splitRequests(requests, mySlots, pacificNow());
  const go = (section: InstructorSection) => openSection('/instructor', section, '/instructor');

  return (
    <Screen wide>
      {tab === 'schedule' && (
        <>
          <PageTop
            action={<Button title="Open a time slot" onPress={() => router.push('/instructor/slot-editor')} />}
          />
          <StatRow>
            <StatTile value={count('booked')} label="Booked lessons" />
            <StatTile value={count('pending')} label="Waiting for a manager" onPress={() => go('requests')} />
            <StatTile value={count('open')} label="Open times" />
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
            {!!ahead.length && requestTable('Requests', ahead)}
            <OpenRequests instructorId={instructorId} />
            {!!over.length && (
              <Section title="Past and cancelled">
                {requestTable('Past and cancelled requests', over)}
              </Section>
            )}
          </>
        ) : (
          <EventCalendar
            events={events}
            loading={loading}
            showPeople={() => true}
            ownInstructorId={instructorId}
            actions={(e, close) => <InstructorActions event={e} close={close} />}
          />
        )}
      </TabPanel>
    </Screen>
  );

  function requestTable(label: string, rows: TimedRequest[]) {
    const swimmer = (t: TimedRequest) => swimmers?.find((s) => s.id === t.request.swimmerId);
    return (
      <DataTable
        label={label}
        rows={rows}
        rowKey={(t) => t.request.id}
        rowName={(t) => swimmer(t)?.name ?? 'Swimmer'}
        columns={[
          { title: 'Swimmer', flex: 1.2, cell: (t) => swimmer(t)?.name ?? 'Swimmer' },
          { title: 'When', flex: 1.4, cell: (t) => (t.when ? formatWhen(t.when) : 'No set time') },
          { title: 'Lesson', flex: 1.2, cell: (t) => `${t.request.lengthMinutes} min, ${t.request.lessonType === 'semi-private' ? 'semi-private' : 'private'}` },
          { title: 'Repeats', width: 90, cell: (t) => (t.request.bookingType === 'recurring' ? 'Every week' : 'One time') },
          {
            title: 'Notes',
            flex: 1.8,
            cell: ({ request: r, ...t }) =>
              [r.offerId ? 'From a manager’s offer' : r.pickedUpAt && 'You picked this up', swimmer({ request: r, ...t })?.notes].filter(Boolean).join('\n'),
          },
          { title: 'Status', width: 130, corner: true, cell: (t) => <StatusPill status={t.status} /> },
        ]}
      />
    );
  }
}

function InstructorActions({ event, close }: { event: CalendarEvent; close: () => void }) {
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
        {!started && <CancelLessonForEveryone slot={event.slot} onDone={close} />}
      </>
    );
  }
  if (event.kind !== 'open') return null;
  return <CancelOpenTime event={event} />;
}
