import { router } from 'expo-router';
import { useState } from 'react';

import {
  Button,
  Disclosure,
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
import { AskAnyInstructor } from '@/features/family/ask-any-instructor';
import { InstructorMatches } from '@/features/family/instructor-matches';
import { OffersForYou } from '@/features/family/offers-for-you';
import { Chips } from '@/features/lesson-records/chips';
import { LessonsToSign } from '@/features/lesson-records/to-sign-list';
import { dollars, LESSON_TYPE_LABEL, lessonPrice } from '@/features/payments/price';
import { occurrences, shortDay } from '@/features/scheduling/series';
import type { Swimmer } from '@/types/booking';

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
  const [tab, setTab] = useState<'book' | 'instructors' | 'requests'>('book');
  const [swimmerId, setSwimmerId] = useState<string>();

  const swimmer = swimmers?.find((s) => s.id === swimmerId) ?? swimmers?.[0];
  const sibling = swimmers?.find((s) => s.id !== swimmer?.id);
  const instructorName = (id?: string) => instructors?.find((i) => i.id === id)?.name ?? 'Any instructor';
  const slotTime = (slotId?: string) => allSlots?.find((s) => s.id === slotId)?.start;

  const nowKey = new Date().toISOString().slice(0, 16);
  const nextLesson = events
    .filter((e) => e.mine && e.kind === 'booked' && e.start >= nowKey)
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  const waiting = myRequests?.filter((r) => r.status === 'pending').length ?? 0;
  const openCount = new Set(events.filter((e) => e.kind === 'open').map((e) => e.slot.id)).size;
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
      <OffersForYou familyId={familyId} />

      {swimmers && swimmers.length > 1 && (
        <Chips
          options={swimmers.map((s) => ({ value: s.id, label: `Booking for ${s.name.split(' ')[0]}` }))}
          value={swimmer?.id}
          onChange={setSwimmerId}
        />
      )}

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'book', label: 'Book a lesson' },
          { value: 'instructors', label: 'Instructors' },
          { value: 'requests', label: 'My requests', count: waiting + toPay },
        ]}
      />

      <TabPanel index={['book', 'instructors', 'requests'].indexOf(tab)}>
        {tab === 'instructors' ? (
          <InstructorMatches familyId={familyId} />
        ) : tab === 'book' ? (
          <>
            <EventCalendar
              events={events}
              loading={loading}
              kinds={['open', 'pending', 'approved', 'booked']}
              showPeople={(e) => !!e.mine}
              actions={(e, close) => (
                <FamilyActions event={e} swimmer={swimmer} sibling={sibling} onRequest={request} close={close} />
              )}
            />
            <Disclosure title="No time that works? Ask any eligible instructor">
              <AskAnyInstructor key={swimmer?.id} familyId={familyId} swimmer={swimmer} />
            </Disclosure>
          </>
        ) : (
          <List empty="No requests yet. Pick an open time under Book a lesson.">
            {myRequests?.map((r, i) => {
              const when = slotTime(r.slotId);
              return (
                <ListRow
                  key={r.id}
                  first={i === 0}
                  title={when ? formatWhen(when) : 'No set time'}
                  detail={`${swimmers?.find((s) => s.id === r.swimmerId)?.name.split(' ')[0] ?? ''} · ${instructorName(r.instructorId)} · ${
                    r.lengthMinutes
                  } min · ${LESSON_TYPE_LABEL[r.lessonType ?? 'private'].toLowerCase()} · ${r.bookingType === 'recurring' ? 'weekly' : 'one-time'}${
                    r.preferredTimes && !r.slotId ? ` · Waiting for an instructor (${r.preferredTimes})` : ''
                  }${r.pickedUpAt ? ' · An instructor picked this up' : ''}${r.denialReason ? ` · Reason: ${r.denialReason}` : ''}`}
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

  async function request(event: CalendarEvent, who: Swimmer[]) {
    for (const s of who) {
      await createRequest({
        familyId,
        swimmerId: s.id,
        slotId: event.slot.id,
        path: s.assignedInstructorId
          ? 'assigned-back-to-back'
          : event.slot.bookingType === 'recurring'
            ? 'waitlist-recurring'
            : 'waitlist-drop-in',
        bookingType: event.slot.bookingType,
        lengthMinutes: event.slot.lengthMinutes,
      });
    }
  }
}

function FamilyActions({
  event,
  swimmer,
  sibling,
  onRequest,
  close,
}: {
  event: CalendarEvent;
  swimmer?: Swimmer;
  sibling?: Swimmer;
  onRequest: (e: CalendarEvent, who: Swimmer[]) => Promise<unknown>;
  close: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function go(who: Swimmer[]) {
    setError(undefined);
    setBusy(true);
    try {
      await onRequest(event, who);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (event.kind === 'open') {
    const price = lessonPrice(event.instructor, event.slot.lessonType, event.slot.lengthMinutes).cents;
    const weeks = event.slot.bookingType === 'recurring' ? occurrences(event.slot) : [];
    // A waitlist family claims a one-time opening; a manager approves the claim.
    const verb = swimmer?.onWaitlist && event.slot.bookingType === 'one-time' ? 'Claim this opening' : 'Request this time';
    const both = event.slot.lessonType === 'semi-private' && sibling && event.spotsLeft >= 2;
    return (
      <>
        <ThemedText type="small">
          {LESSON_TYPE_LABEL[event.slot.lessonType ?? 'private']} lesson · {dollars(price)} per person
          {weeks.length ? `, per lesson · ${weeks.length} weekly lessons` : ''}
        </ThemedText>
        {weeks.length > 0 && (
          <ThemedText type="small" themeColor="textSecondary">
            Dates: {weeks.map((w) => `${shortDay(w.start)}${w.moved ? ' (moved)' : ''}`).join(', ')}
          </ThemedText>
        )}
        <Button
          title={busy ? 'Sending…' : `${verb}${swimmer ? ` for ${shortName(swimmer.name)}` : ''}`}
          disabled={busy || !swimmer}
          onPress={() => swimmer && go([swimmer])}
        />
        {both && swimmer && (
          <Button
            title={`Request for ${shortName(swimmer.name)} and ${shortName(sibling.name)} (semi-private)`}
            variant="secondary"
            disabled={busy}
            onPress={() => go([swimmer, sibling])}
          />
        )}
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
