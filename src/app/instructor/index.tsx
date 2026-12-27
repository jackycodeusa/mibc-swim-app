import { router } from 'expo-router';

import {
  Button,
  Disclosure,
  EmptyState,
  formatWhen,
  Screen,
  Section,
  StatRow,
  StatTile,
  StatusPill,
} from '@/components/basics';
import { Hero, HeroPanel } from '@/components/hero';
import { RecordBoxes } from '@/components/record-boxes';
import { TabPanel } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { useSection } from '@/components/sidebar';
import { getRequests, getSlots } from '@/data/api';
import { useSwimmerLookup } from '@/data/lookup';
import { useData } from '@/data/use-data';
import { InstructorPoints } from '@/features/points/points';
import { useSession } from '@/features/auth/session';
import { CancelLessonForEveryone } from '@/features/calendar/cancel-lesson';
import { CancelOpenTime } from '@/features/calendar/cancel-open-time';
import { formatLongDate, formatShortTime, lessonStarted } from '@/features/calendar/dates';
import { EventCalendar } from '@/features/calendar/event-calendar';
import { isOver, type CalendarEvent } from '@/features/calendar/events';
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
import { bookedAhead, lessonTime, nextLessonTitle, timeUntil } from '@/features/calendar/next-lesson';
import { TaughtLessons } from '@/features/instructor/taught-lessons';
import { InstructorNotes } from '@/features/notes/notes';
import { TradeBoard } from '@/features/trades/trade-board';
import { useNow } from '@/hooks/use-now';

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
  const swimmerOf = useSwimmerLookup();
  const tab = useSection<InstructorSection>('schedule', INSTRUCTOR_SECTIONS);

  const nowKey = useNow();
  // Count what's ahead by slot (a weekly series is one lesson time, not one per week).
  const count = (kind: CalendarEvent['kind']) =>
    loaded ? new Set(events.filter((e) => e.kind === kind && !isOver(e, nowKey)).map((e) => e.slot.id)).size : '…';
  const [nextLesson, afterThat] = bookedAhead(events, nowKey);
  const swimmersOn = (e: CalendarEvent) => e.people.map((p) => p.swimmer?.name).filter(Boolean).join(' and ');
  const requests = myRequests ?? [];
  const { ahead, over } = splitRequests(requests, mySlots, nowKey);
  const go = (section: InstructorSection) => openSection('/instructor', section, '/instructor');

  return (
    <Screen
      wide
      hero={
        tab === 'schedule' && (
          <Hero
            title={
              nextLesson
                ? nextLessonTitle(nextLesson, nowKey)
                : `Hello, ${(session?.displayName ?? '').replace(/^Coach\s+/i, '').split(' ')[0] || 'coach'}`
            }
            subtitle={
              nextLesson
                ? [timeUntil(nextLesson.start, nowKey), swimmersOn(nextLesson), `${nextLesson.lengthMinutes}\u00a0minutes`].filter(Boolean).join(', ')
                : loaded
                  ? 'No lessons coming up. Open a time and families can ask for it.'
                  : undefined
            }
            action={{ label: 'Open a time slot', onPress: () => router.push('/instructor/slot-editor') }}
            panel={
              afterThat && (
                <HeroPanel
                  label="After that"
                  value={lessonTime(afterThat, nowKey)}
                  detail={[swimmersOn(afterThat), `${afterThat.lengthMinutes} minutes`].filter(Boolean).join(', ')}
                />
              )
            }
          />
        )
      }>
      {tab === 'schedule' && (
        <>
          <StatRow>
            <StatTile value={count('booked')} label="Booked lessons" tone="confirmed" />
            <StatTile value={count('pending')} label="Waiting for a manager" tone="pending" onPress={() => go('requests')} />
            <StatTile value={count('open')} label="Open times" tone="open" />
          </StatRow>
          <LessonStrip events={events} now={nowKey} who="swimmer" onPast={() => go('past')} />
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
        ) : tab === 'past' ? (
          <TaughtLessons instructorId={instructorId} />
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
            {!!ahead.length && requestBoxes('Requests', ahead)}
            <OpenRequests instructorId={instructorId} />
            {!!over.length && (
              <Section title="Past and cancelled">
                {requestBoxes('Past and cancelled requests', over)}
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

  function requestBoxes(label: string, rows: TimedRequest[]) {
    const swimmer = (t: TimedRequest) => swimmerOf(t.request.swimmerId);
    return (
      <RecordBoxes
        label={label}
        rows={rows}
        rowKey={(t) => t.request.id}
        rowName={(t) => swimmer(t)?.name ?? 'Swimmer'}
        fields={[
          { title: 'Swimmer', cell: (t) => swimmer(t)?.name ?? 'Swimmer' },
          { title: 'When', cell: (t) => (t.when ? formatWhen(t.when) : 'No set time') },
          { title: 'Lesson', cell: (t) => `${t.request.lengthMinutes} min, ${t.request.lessonType === 'semi-private' ? 'semi-private' : 'private'}` },
          { title: 'Repeats', cell: (t) => (t.request.bookingType === 'recurring' ? 'Every week' : 'One time') },
          {
            title: 'Notes',
            cell: ({ request: r, ...t }) =>
              [r.offerId ? 'From a manager’s offer' : r.pickedUpAt && 'You picked this up', swimmer({ request: r, ...t })?.notes].filter(Boolean).join('\n'),
          },
          { title: 'Status', corner: true, cell: (t) => <StatusPill status={t.status} /> },
        ]}
      />
    );
  }
}

function InstructorActions({ event, close }: { event: CalendarEvent; close: () => void }) {
  const swimmerOf = useSwimmerLookup();
  const paid = event.requests.filter((r) => r.status === 'confirmed');
  const nameOf = (id: string) => swimmerOf(id)?.name.split(' ')[0] ?? 'swimmer';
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
