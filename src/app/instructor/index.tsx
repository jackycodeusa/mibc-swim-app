import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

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
import { cancelSlot, getInstructor, getRequests, getSlots, getSwimmers } from '@/data/api';
import { SAMPLE_INSTRUCTOR_ID } from '@/data/session';
import { useData } from '@/data/use-data';
import { Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { EventCalendar } from '@/features/calendar/event-calendar';
import { EVENT_KINDS, type CalendarEvent } from '@/features/calendar/events';
import { useCalendarEvents } from '@/features/calendar/use-calendar-events';
import { openInGoogleCalendar } from '@/features/google/calendar-link';
import { FamilyMatches } from '@/features/instructor/family-matches';
import { OpenRequests } from '@/features/instructor/open-requests';
import { WeeklySeries } from '@/features/instructor/weekly-series';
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
  const { data: myRequests } = useData(() => getRequests({ instructorId }), [instructorId]);
  const { data: mySlots } = useData(() => getSlots({ instructorId }), [instructorId]);
  const { data: swimmers } = useData(() => getSwimmers());
  const [tab, setTab] = useState<'schedule' | 'weekly' | 'families' | 'requests' | 'voucher'>('schedule');

  // Count lessons by slot (a weekly series is one lesson time, not one per week).
  const count = (kind: CalendarEvent['kind']) => new Set(events.filter((e) => e.kind === kind).map((e) => e.slot.id)).size;
  const requests = myRequests ?? [];
  const slotOf = (id?: string) => mySlots?.find((s) => s.id === id);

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
          { value: 'weekly', label: 'Weekly' },
          { value: 'families', label: 'Families' },
          { value: 'requests', label: 'Requests', count: count('pending') },
          { value: 'voucher', label: 'Voucher' },
        ]}
      />

      <TabPanel index={['schedule', 'weekly', 'families', 'requests', 'voucher'].indexOf(tab)}>
        {tab === 'families' ? (
          <FamilyMatches instructorId={instructorId} />
        ) : tab === 'voucher' ? (
          <CoachVoucher instructorId={instructorId} />
        ) : tab === 'weekly' ? (
          <WeeklySeries instructorId={instructorId} />
        ) : tab === 'schedule' ? (
          <EventCalendar
            events={events}
            loading={loading}
            showPeople={() => true}
            actions={(e, close) => <InstructorActions event={e} close={close} />}
          />
        ) : (
          <>
            <List empty="No requests yet.">
              {requests.map((r, i) => {
                const slot = slotOf(r.slotId);
                return (
                  <ListRow
                    key={r.id}
                    first={i === 0}
                    title={swimmers?.find((s) => s.id === r.swimmerId)?.name ?? 'Swimmer'}
                    detail={`${slot ? formatWhen(slot.start) : 'No set time'} · ${r.lengthMinutes} min · ${
                      r.bookingType === 'recurring' ? 'weekly' : 'one-time'
                    }${r.lessonType === 'semi-private' ? ' · semi-private' : ''}${r.pickedUpAt ? ' · you picked this up' : ''}${
                      r.offerId ? ' · from a manager’s offer' : ''
                    }`}
                    right={<StatusPill status={r.status} />}
                  />
                );
              })}
            </List>
            <View style={{ marginTop: Spacing.four }}>
              <OpenRequests instructorId={instructorId} />
            </View>
          </>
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
    return (
      <>
        {paid.map((r) => (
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
