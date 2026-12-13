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
import { cancelSlot, getInstructor } from '@/data/api';
import { SAMPLE_INSTRUCTOR_ID } from '@/data/session';
import { useData } from '@/data/use-data';
import { useSession } from '@/features/auth/session';
import { EventCalendar } from '@/features/calendar/event-calendar';
import { EVENT_KINDS, type CalendarEvent } from '@/features/calendar/events';
import { useCalendarEvents } from '@/features/calendar/use-calendar-events';
import { openInGoogleCalendar } from '@/features/google/calendar-link';
import { CoachVoucher } from '@/features/vouchers/coach-voucher';

/**
 * Instructor home. A calendar of this instructor's lesson times. Click one to
 * see who is enrolled, their guardian's contact details, and the request.
 */
export default function InstructorHome() {
  const session = useSession();
  const instructorId = session?.role === 'instructor' ? session.accountId : SAMPLE_INSTRUCTOR_ID;
  const { data: me } = useData(() => getInstructor(instructorId), [instructorId]);
  const { events, loading } = useCalendarEvents('instructor', instructorId);
  const [tab, setTab] = useState<'schedule' | 'requests' | 'voucher'>('schedule');

  const count = (kind: CalendarEvent['kind']) => events.filter((e) => e.kind === kind).length;
  const requests = events.filter((e) => e.request);

  return (
    <Screen wide>
      <PageTop
        title={`Hi, ${me?.name ?? '…'}`}
        subtitle="Your lesson times and who is booked into them."
        action={<Button title="+ Open a time slot" onPress={() => router.push('/instructor/slot-editor')} />}
      />

      <StatRow>
        <StatTile value={count('booked')} label="Booked lessons" color={EVENT_KINDS.booked.color} />
        <StatTile value={count('pending')} label="Waiting for a manager" color={EVENT_KINDS.pending.color} />
        <StatTile value={count('open')} label="Open times" color={EVENT_KINDS.open.color} />
      </StatRow>

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'schedule', label: 'My schedule' },
          { value: 'requests', label: 'Requests', count: count('pending') },
          { value: 'voucher', label: 'Voucher' },
        ]}
      />

      <TabPanel index={['schedule', 'requests', 'voucher'].indexOf(tab)}>
        {tab === 'voucher' ? (
          <CoachVoucher instructorId={instructorId} />
        ) : tab === 'schedule' ? (
          <EventCalendar
            events={events}
            loading={loading}
            showPeople={() => true}
            actions={(e, close) => <InstructorActions event={e} close={close} />}
          />
        ) : (
          <List empty="No requests yet.">
            {requests.map((e, i) => (
              <ListRow
                key={e.id}
                first={i === 0}
                title={e.swimmer?.name ?? 'Swimmer'}
                detail={`${formatWhen(e.start)} · ${e.lengthMinutes} min · ${e.slot.bookingType === 'recurring' ? 'weekly' : 'one-time'}`}
                right={<StatusPill status={e.request!.status} />}
              />
            ))}
          </List>
        )}
      </TabPanel>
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
