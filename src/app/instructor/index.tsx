import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Card, formatWhen, PageHeader, Screen, Section, StatRow, StatTile, StatusPill } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { cancelSlot, getInstructor } from '@/data/api';
import { SAMPLE_INSTRUCTOR_ID } from '@/data/session';
import { useData } from '@/data/use-data';
import { useSession } from '@/features/auth/session';
import { EventCalendar } from '@/features/calendar/event-calendar';
import { EVENT_KINDS, type CalendarEvent } from '@/features/calendar/events';
import { useCalendarEvents } from '@/features/calendar/use-calendar-events';
import { openInGoogleCalendar } from '@/features/google/calendar-link';

/**
 * Instructor home. A calendar of this instructor's lesson times. Click one to
 * see who is enrolled, their guardian's contact details, and the request.
 */
export default function InstructorHome() {
  const session = useSession();
  const instructorId = session?.role === 'instructor' ? session.accountId : SAMPLE_INSTRUCTOR_ID;
  const { data: me } = useData(() => getInstructor(instructorId), [instructorId]);
  const { events, loading } = useCalendarEvents('instructor', instructorId);

  const count = (kind: CalendarEvent['kind']) => events.filter((e) => e.kind === kind).length;
  const requests = events.filter((e) => e.request);

  return (
    <Screen wide>
      <PageHeader title={`Hi, ${me?.name ?? '…'}`} subtitle="Your lesson times and who is booked into them." />

      <StatRow>
        <StatTile value={count('booked')} label="Booked lessons" color={EVENT_KINDS.booked.color} />
        <StatTile value={count('pending')} label="Waiting for a manager" color={EVENT_KINDS.pending.color} />
        <StatTile value={count('open')} label="Open times" color={EVENT_KINDS.open.color} />
      </StatRow>

      <Button title="+ Open a one-time slot" onPress={() => router.push('/instructor/slot-editor')} />

      <Section title="My schedule" hint="Click a lesson to see the swimmer, their guardian and the request.">
        <EventCalendar
          events={events}
          loading={loading}
          showPeople={() => true}
          actions={(e, close) => <InstructorActions event={e} close={close} />}
        />
      </Section>

      <Section title="Requests for me">
        {requests.length === 0 && <ThemedText type="small">No requests yet.</ThemedText>}
        {requests.map((e) => (
          <Card key={e.id}>
            <ThemedText type="smallBold">{e.swimmer?.name ?? 'Swimmer'}</ThemedText>
            <ThemedText type="small">
              {formatWhen(e.start)} · {e.lengthMinutes} min · {e.slot.bookingType === 'recurring' ? 'weekly' : 'one-time'}
            </ThemedText>
            <StatusPill status={e.request!.status} />
          </Card>
        ))}
      </Section>
    </Screen>
  );
}

function InstructorActions({ event, close }: { event: CalendarEvent; close: () => void }) {
  const [busy, setBusy] = useState(false);
  if (event.kind === 'booked' && event.request) {
    const requestId = event.request.id;
    return (
      <>
        <Button
          title="Fill out lesson record"
          onPress={() => {
            close();
            // Let the details panel finish closing before the next screen opens.
            setTimeout(() => router.push({ pathname: '/instructor/lesson-record', params: { requestId } }), 300);
          }}
        />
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
