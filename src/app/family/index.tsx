import { router } from 'expo-router';
import { useState } from 'react';

import {
  Button,
  formatWhen,
  List,
  ListRow,
  PageTop,
  Screen,
  StatRow,
  StatTile,
  StatusPill,
  Tabs,
} from '@/components/basics';
import { TabPanel } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { createRequest, getInstructors, getRequests, getSlots, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { useSession } from '@/features/auth/session';
import { formatShortTime } from '@/features/calendar/dates';
import { EventCalendar } from '@/features/calendar/event-calendar';
import { EVENT_KINDS, shortName, type CalendarEvent } from '@/features/calendar/events';
import { useCalendarEvents } from '@/features/calendar/use-calendar-events';
import { openInGoogleCalendar } from '@/features/google/calendar-link';
import { LessonsToSign } from '@/features/lesson-records/to-sign-list';

/**
 * Family home. A short summary, then two tabs: the calendar to book from, and
 * your requests. Hover or press and hold a time for a summary; open it to see
 * the instructor and request it.
 */
export default function FamilyHome() {
  // The root layout only shows this screen to a signed-in family.
  const session = useSession();
  const familyId = session?.accountId ?? '';
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const { data: allSlots } = useData(() => getSlots());
  const { data: instructors } = useData(() => getInstructors());
  const { data: myRequests } = useData(() => getRequests({ familyId }), [familyId]);
  const { events, loading } = useCalendarEvents('family', familyId);
  const [tab, setTab] = useState<'book' | 'requests'>('book');

  const swimmer = swimmers?.[0];
  const instructorName = (id?: string) => instructors?.find((i) => i.id === id)?.name ?? 'Any instructor';
  const slotTime = (slotId?: string) => allSlots?.find((s) => s.id === slotId)?.start;

  const nowKey = new Date().toISOString().slice(0, 16);
  const nextLesson = events.find((e) => e.mine && e.kind === 'booked' && e.start >= nowKey);
  const waiting = myRequests?.filter((r) => r.status === 'pending').length ?? 0;
  const openCount = events.filter((e) => e.kind === 'open').length;
  const toPay = myRequests?.filter((r) => r.status === 'approved').length ?? 0;

  return (
    <Screen wide>
      <PageTop
        title={`Hi, ${session?.displayName.split(' ')[0] ?? 'there'}`}
        subtitle={swimmer ? `Booking swim lessons for ${swimmer.name}` : 'Swim lessons'}
      />

      <StatRow>
        <StatTile
          value={
            nextLesson
              ? new Date(nextLesson.start).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                })
              : '—'
          }
          label={nextLesson ? `Next lesson, ${formatShortTime(nextLesson.start)}` : 'No lesson booked yet'}
          color={EVENT_KINDS.booked.color}
        />
        <StatTile value={waiting} label="Waiting for review" color={EVENT_KINDS.pending.color} />
        <StatTile value={openCount} label="Open times" color={EVENT_KINDS.open.color} />
      </StatRow>

      <LessonsToSign familyId={familyId} />

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'book', label: 'Book a lesson' },
          { value: 'requests', label: 'My requests', count: waiting + toPay },
        ]}
      />

      <TabPanel index={tab === 'book' ? 0 : 1}>
        {tab === 'book' ? (
          <EventCalendar
            events={events}
            loading={loading}
            kinds={['open', 'pending', 'approved', 'booked']}
            showPeople={(e) => !!e.mine}
            actions={(e, close) => <FamilyActions event={e} swimmerName={swimmer?.name} onRequest={request} close={close} />}
          />
        ) : (
          <List empty="No requests yet. Pick an open time under Book a lesson.">
            {myRequests?.map((r, i) => {
              const when = slotTime(r.slotId);
              return (
                <ListRow
                  key={r.id}
                  first={i === 0}
                  title={when ? formatWhen(when) : 'No set time'}
                  detail={`${instructorName(r.instructorId)} · ${r.lengthMinutes} min · ${r.bookingType === 'recurring' ? 'weekly' : 'one-time'}${r.denialReason ? ` · Reason: ${r.denialReason}` : ''}`}
                  right={<StatusPill status={r.status} />}>
                  {r.status === 'approved' && <Button title="Pay and book" onPress={() => goToCheckout(r.id)} />}
                </ListRow>
              );
            })}
          </List>
        )}
      </TabPanel>
    </Screen>
  );

  function request(event: CalendarEvent) {
    if (!swimmer) return Promise.resolve();
    return createRequest({
      familyId,
      swimmerId: swimmer.id,
      slotId: event.slot.id,
      path: swimmer.assignedInstructorId ? 'assigned-back-to-back' : 'waitlist-drop-in',
      bookingType: event.slot.bookingType,
      lengthMinutes: event.slot.lengthMinutes,
    });
  }
}

function FamilyActions({
  event,
  swimmerName,
  onRequest,
  close,
}: {
  event: CalendarEvent;
  swimmerName?: string;
  onRequest: (e: CalendarEvent) => Promise<unknown>;
  close: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  if (event.kind === 'open') {
    return (
      <>
        <Button
          title={busy ? 'Sending…' : `Request this time${swimmerName ? ` for ${shortName(swimmerName)}` : ''}`}
          disabled={busy || !swimmerName}
          onPress={async () => {
            setError(undefined);
            setBusy(true);
            try {
              await onRequest(event);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        />
        {error && (
          <ThemedText type="small" style={{ color: '#B4483C' }}>
            {error}
          </ThemedText>
        )}
      </>
    );
  }
  if (event.kind === 'pending') {
    return <ThemedText type="small">You asked for this time. A manager will review it soon.</ThemedText>;
  }
  if (event.kind === 'approved' && event.request) {
    const id = event.request.id;
    return (
      <Button
        title="Approved! Pay and book"
        onPress={() => {
          close();
          // Let the details panel finish closing before the next screen opens.
          setTimeout(() => goToCheckout(id), 300);
        }}
      />
    );
  }
  if (event.kind === 'booked' && event.mine) {
    return <Button title="Add to Google Calendar" variant="secondary" onPress={() => openInGoogleCalendar(event)} />;
  }
  return null;
}

function goToCheckout(requestId: string) {
  router.push({ pathname: '/family/checkout', params: { requestId } });
}
