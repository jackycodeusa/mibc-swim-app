import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Button,
  Disclosure,
  formatWhen,
  PageTop,
  Screen,
  Section,
  StatRow,
  StatTile,
  StatusPill,
} from '@/components/basics';
import { Box, BoxGrid, Fact } from '@/components/controls';
import { TabPanel } from '@/components/motion';
import { useSection } from '@/components/sidebar';
import { ThemedText } from '@/components/themed-text';
import { createRequest, getInstructors, getRequests, getSlots, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { FamilyPrograms } from '@/features/programs/programs';
import { QuoteCard } from '@/features/quotes/quote-rotator';
import { useSession } from '@/features/auth/session';
import { formatShortTime, pacificNow } from '@/features/calendar/dates';
import { EventCalendar } from '@/features/calendar/event-calendar';
import { EVENT_KINDS, shortName, type CalendarEvent } from '@/features/calendar/events';
import { useCalendarEvents } from '@/features/calendar/use-calendar-events';
import { openInGoogleCalendar } from '@/features/google/calendar-link';
import { InstructorDirectory } from '@/features/directory/directory';
import { AskAnyInstructor } from '@/features/family/ask-any-instructor';
import { WithdrawRequest } from '@/features/family/withdraw-request';
import { InstructorMatches } from '@/features/family/instructor-matches';
import { MySwimmers, PastLessons } from '@/features/family/my-swimmers';
import { FAMILY_SECTIONS, type FamilySection } from '@/features/navigation/role-nav';
import { OffersForYou } from '@/features/family/offers-for-you';
import { Chips } from '@/features/lesson-records/chips';
import { LessonsToSign } from '@/features/lesson-records/to-sign-list';
import { dollars, LESSON_TYPE_LABEL, lessonPrice } from '@/features/payments/price';
import { occurrences, shortDay } from '@/features/scheduling/series';
import { MemberAccount } from '@/features/billing/member-account';
import { LessonStrip } from '@/features/calendar/lesson-strip';
import { FamilyFeedback } from '@/features/notes/notes';
import type { Swimmer } from '@/types/booking';
import { openSection } from '@/features/navigation/go';

/**
 * Family home. The sidebar picks the section: an overview, the calendar to
 * book from (hover or press and hold a time for a summary; open it to see the
 * instructor and request it), instructors, the kids, their previous lessons,
 * lessons to sign, and requests to pay for.
 */
export default function FamilyHome() {
  // The root layout only shows this screen to a signed-in family.
  const session = useSession();
  const familyId = session?.accountId ?? '';
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const { data: allSlots } = useData(() => getSlots());
  const { data: instructors } = useData(() => getInstructors());
  const { data: myRequests } = useData(() => getRequests({ familyId }), [familyId]);
  const { events, loading, loaded } = useCalendarEvents('family', familyId);
  const tab = useSection<FamilySection>('home', FAMILY_SECTIONS);
  const [swimmerId, setSwimmerId] = useState<string>();
  // Shown above the calendar when only part of a two-swimmer request went through
  // (the details panel has already moved on to "Waiting for review" by then).
  const [partial, setPartial] = useState<string>();

  const swimmer = swimmers?.find((s) => s.id === swimmerId) ?? swimmers?.[0];
  const sibling = swimmers?.find((s) => s.id !== swimmer?.id);
  const instructorName = (id?: string) => instructors?.find((i) => i.id === id)?.name ?? 'Any instructor';
  const slotTime = (slotId?: string) => allSlots?.find((s) => s.id === slotId)?.start;

  // Lesson starts are Pacific wall-clock times.
  const nowKey = pacificNow().slice(0, 16);
  const nextLesson = events
    .filter((e) => e.mine && e.kind === 'booked' && e.start >= nowKey)
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  const waiting = myRequests?.filter((r) => r.status === 'pending').length ?? 0;
  const openCount = new Set(events.filter((e) => e.kind === 'open').map((e) => e.slot.id)).size;

  return (
    <Screen wide>
      {tab === 'home' && (
        <>
          <PageTop
            title={`Hi, ${session?.displayName.split(' ')[0] ?? 'there'}`}
            subtitle={swimmer ? `Swim lessons for ${swimmers?.map((s) => s.name.split(' ')[0]).join(' and ')}` : 'Swim lessons'}
            action={<Button title="Book a lesson" onPress={() => openSection('/family', 'book', '/family')} />}
          />
          <StatRow>
            <StatTile
              value={
                !loaded
                  ? '…'
                  : nextLesson
                    ? new Date(nextLesson.start).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                      })
                    : '—'
              }
              label={
                !loaded ? 'Next lesson' : nextLesson ? `Next lesson, ${formatShortTime(nextLesson.start)}` : 'No lesson booked yet'
              }
              color={EVENT_KINDS.booked.color}
            />
            <StatTile value={myRequests ? waiting : '…'} label="Waiting for review" color={EVENT_KINDS.pending.color} />
            <StatTile value={loaded ? openCount : '…'} label="Open times" color={EVENT_KINDS.open.color} />
          </StatRow>
          <QuoteCard />
          <LessonStrip
            events={events.filter((e) => e.mine)}
            who="instructor"
            title="Your recent and upcoming lessons"
            // An approved lesson goes straight to checkout; the others open My requests.
            onPress={(e) =>
              e.kind === 'approved' && e.request ? goToCheckout(e.request.id) : openSection('/family', 'requests', '/family')
            }
          />
        </>
      )}

      <TabPanel index={FAMILY_SECTIONS.findIndex((s) => s.key === tab)}>
        {tab === 'home' ? (
          <>
            <LessonsToSign familyId={familyId} />
            <OffersForYou familyId={familyId} />
            <Section title="Calendar" hint="Your lessons and the open times. Open one to see it or ask for it.">
              <EventCalendar
                events={events}
                loading={loading}
                kinds={['open', 'pending', 'approved', 'booked']}
                showPeople={(e) => !!e.mine}
                actions={(e, close) => (
                  <FamilyActions event={e} swimmer={swimmer} sibling={sibling} onRequest={request} close={close} />
                )}
              />
            </Section>
          </>
        ) : tab === 'account' ? (
          <MemberAccount familyId={familyId} />
        ) : tab === 'programs' ? (
          <FamilyPrograms familyId={familyId} />
        ) : tab === 'feedback' ? (
          <FamilyFeedback familyId={familyId} />
        ) : tab === 'instructors' || tab === 'search-instructors' ? (
          <>
            <InstructorMatches familyId={familyId} />
            <Disclosure title="Search all instructors">
              <InstructorDirectory />
            </Disclosure>
          </>
        ) : tab === 'swimmers' ? (
          <MySwimmers familyId={familyId} />
        ) : tab === 'past' ? (
          <PastLessons familyId={familyId} />
        ) : tab === 'to-sign' ? (
          <LessonsToSign familyId={familyId} emptyText="Nothing to sign. Your instructor’s slips show here after each lesson." />
        ) : tab === 'book' ? (
          <>
            {swimmers && swimmers.length > 1 && (
              <Chips
                options={swimmers.map((s) => ({ value: s.id, label: `Booking for ${s.name.split(' ')[0]}` }))}
                value={swimmer?.id}
                onChange={setSwimmerId}
              />
            )}
            {partial && (
              <ThemedText type="small" accessibilityRole="alert" style={{ color: '#B4483C' }}>
                {partial}
              </ThemedText>
            )}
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
          <>
            <OffersForYou familyId={familyId} />
            {myRequests && myRequests.length === 0 && (
              <ThemedText type="small" themeColor="textSecondary">
                No requests yet. Pick an open time under Book a lesson.
              </ThemedText>
            )}
            <BoxGrid min={260}>
              {myRequests?.map((r) => {
                const when = slotTime(r.slotId);
                return (
                  <Box key={r.id}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                      <ThemedText type="smallBold" style={{ flex: 1 }}>
                        {when ? formatWhen(when) : 'No set time'}
                      </ThemedText>
                      <StatusPill status={r.status} />
                    </View>
                    <Fact label="Swimmer" value={swimmers?.find((s) => s.id === r.swimmerId)?.name.split(' ')[0]} />
                    <Fact label="Instructor" value={instructorName(r.instructorId)} />
                    <Fact label="Lesson" value={`${r.lengthMinutes} min, ${LESSON_TYPE_LABEL[r.lessonType ?? 'private'].toLowerCase()}`} />
                    <Fact label="Repeats" value={r.bookingType === 'recurring' ? 'Every week' : 'One time'} />
                    <Fact label="Times" value={r.preferredTimes && !r.slotId ? `Waiting for an instructor (${r.preferredTimes})` : ''} />
                    <Fact label="Update" value={r.pickedUpAt ? 'An instructor picked this up' : ''} />
                    <Fact label="Reason" value={r.denialReason} />
                    <View style={{ flex: 1 }} />
                    {r.status === 'approved' && <Button title="Book it" onPress={() => goToCheckout(r.id)} />}
                    {(r.status === 'pending' || r.status === 'approved') && <WithdrawRequest requestId={r.id} />}
                  </Box>
                );
              })}
            </BoxGrid>
          </>
        )}
      </TabPanel>
    </Screen>
  );

  async function request(event: CalendarEvent, who: Swimmer[]) {
    setPartial(undefined);
    const sent: Swimmer[] = [];
    for (const s of who) {
      try {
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
        sent.push(s);
      } catch (e) {
        // Nothing went through: show the error in the details panel, which is still open.
        if (!sent.length) throw e;
        setPartial(
          `${sent.map((x) => shortName(x.name)).join(' and ')} asked for this time, but ${shortName(s.name)} couldn’t be added: ${(e as Error).message}`,
        );
        return;
      }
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
          {LESSON_TYPE_LABEL[event.slot.lessonType ?? 'private']} lesson, {dollars(price)} per person
          {weeks.length ? `, per lesson, ${weeks.length} weekly lessons` : ''}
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
    return (
      <>
        <ThemedText type="small">You asked for this time. A manager will review it soon.</ThemedText>
        {event.request && <WithdrawRequest requestId={event.request.id} onDone={close} />}
      </>
    );
  }
  if (event.kind === 'approved' && event.request) {
    const id = event.request.id;
    return (
      <>
        <Button
          title="Approved! Book it"
          onPress={() => {
            close();
            // Let the details panel finish closing before the next screen opens.
            setTimeout(() => goToCheckout(id), 300);
          }}
        />
        <WithdrawRequest requestId={id} onDone={close} />
      </>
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
