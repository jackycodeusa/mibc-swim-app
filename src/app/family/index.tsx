import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Button,
  ButtonRow,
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
import { Segmented } from '@/components/controls';
import { TabPanel } from '@/components/motion';
import { useSection } from '@/components/sidebar';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { createRequest, getInstructors, getOpenTimes, getRequests, getSlots, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { FamilyPrograms } from '@/features/programs/programs';
import { QuoteRotator } from '@/features/quotes/quote-rotator';
import { useSession } from '@/features/auth/session';
import { CancelMyLesson } from '@/features/calendar/cancel-lesson';
import { pacificNow } from '@/features/calendar/dates';
import { EventCalendar, type EventCalendarProps } from '@/features/calendar/event-calendar';
import { shortName, type CalendarEvent } from '@/features/calendar/events';
import { useCalendarEvents, useClubCalendar } from '@/features/calendar/use-calendar-events';
import { openInGoogleCalendar } from '@/features/google/calendar-link';
import { InstructorDirectory } from '@/features/directory/directory';
import { AskAnyInstructor } from '@/features/family/ask-any-instructor';
import { WithdrawRequest } from '@/features/family/withdraw-request';
import { InstructorMatches } from '@/features/family/instructor-matches';
import { MySwimmers, PastLessons } from '@/features/family/my-swimmers';
import { FAMILY_SECTIONS, type FamilySection } from '@/features/navigation/role-nav';
import { OffersForYou } from '@/features/family/offers-for-you';
import { MembershipNotice, useMembershipWaiting } from '@/features/family/membership-notice';
import { Chips } from '@/features/lesson-records/chips';
import { LessonsToSign } from '@/features/lesson-records/to-sign-list';
import { LESSON_TYPE_LABEL } from '@/features/payments/price';
import { lessonsAhead, shortDay } from '@/features/scheduling/series';
import { MemberAccount } from '@/features/billing/member-account';
import { ErrorText } from '@/features/manager/field';
import { splitRequests, type TimedRequest } from '@/features/scheduling/request-timing';
import { useAction } from '@/hooks/use-action';
import { useNow } from '@/hooks/use-now';
import { useDense } from '@/hooks/use-dense';
import { useTheme } from '@/hooks/use-theme';
import { LessonStrip } from '@/features/calendar/lesson-strip';
import { bookedAhead, lessonTime, nextLessonTitle, timeUntil } from '@/features/calendar/next-lesson';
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
  const theme = useTheme();
  const docked = useDense();
  const session = useSession();
  /** Set when they came from an instructor's card: Book a lesson opens on that instructor. */
  const { instructor: chosenInstructor } = useLocalSearchParams<{ instructor?: string }>();
  const familyId = session?.accountId ?? '';
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const { data: instructors } = useData(() => getInstructors());
  const { data: myRequests } = useData(() => getRequests({ familyId }), [familyId]);
  const slotIds = [...new Set((myRequests ?? []).flatMap((r) => r.slotId ?? []))].join();
  const { data: mySlots } = useData(
    () => (myRequests ? getSlots({ ids: slotIds ? slotIds.split(',') : [] }) : Promise.resolve(undefined)),
    [!myRequests, slotIds],
  );
  const { events, loaded } = useCalendarEvents('family', familyId);
  /** Each instructor's open times, for the Instructors page. */
  const { data: openTimes } = useData(() => getOpenTimes(), [familyId]);
  const tab = useSection<FamilySection>('home', FAMILY_SECTIONS);
  /** A new sign-up waiting for a manager to confirm the membership: a notice in place of booking buttons. */
  const unconfirmed = useMembershipWaiting(familyId);
  const [swimmerId, setSwimmerId] = useState<string>();
  // Shown above the calendar when only part of a two-swimmer request went through
  // (the details panel has already moved on to "Waiting for review" by then).
  const [partial, setPartial] = useState<string>();

  const swimmer = swimmers?.find((s) => s.id === swimmerId) ?? swimmers?.[0];
  const instructorName = (id?: string) => instructors?.find((i) => i.id === id)?.name ?? 'Any instructor';

  // Lesson starts are Pacific wall-clock times.
  const nowKey = useNow();
  const [nextLesson, afterThat] = bookedAhead(events, nowKey);
  const about = (e: CalendarEvent) => [e.label, e.instructor?.name].filter(Boolean).join(' with ');
  const { ahead, over } = splitRequests(myRequests ?? [], mySlots, nowKey);
  const waiting = ahead.filter((t) => t.request.status === 'pending').length;
  const openCount = Object.values(openTimes ?? {}).reduce((sum, n) => sum + n, 0);
  const openBy = openTimes && new Map(Object.entries(openTimes));
  const go = (section: FamilySection, instructor?: string) => openSection('/family', section, '/family', instructor);

  return (
    <Screen
      wide
      hero={
        tab === 'home' && (
          <Hero
            title={nextLesson ? nextLessonTitle(nextLesson, nowKey) : swimmers?.length ? `Lessons for ${swimmers.map((s) => s.name.split(' ')[0]).join(' and ')}` : 'Your lessons'}
            subtitle={
              nextLesson
                ? [timeUntil(nextLesson.start, nowKey), about(nextLesson), `${nextLesson.lengthMinutes}\u00a0minutes`].filter(Boolean).join(', ')
                : loaded && !unconfirmed
                  ? 'No lesson coming up. Pick a time that suits you.'
                  : undefined
            }
            action={unconfirmed ? undefined : { label: 'Book a lesson', onPress: () => go('book') }}
            panel={
              afterThat && (
                <HeroPanel
                  label="After that"
                  value={lessonTime(afterThat, nowKey)}
                  detail={about(afterThat)}
                  onPress={() => go('requests')}
                />
              )
            }
          />
        )
      }>
      {tab === 'home' && (
        <>
          {unconfirmed && <MembershipNotice />}
          <StatRow>
            <StatTile value={myRequests ? waiting : '…'} label="Waiting for review" tone="pending" onPress={() => go('requests')} />
            <StatTile value={openTimes ? openCount : '…'} label="Open times" tone="open" onPress={() => go('book')} />
          </StatRow>
          {/* The docked sidebar already shows one. */}
          {!docked && <QuoteRotator compact align="left" />}
          <LessonStrip
            events={events}
            now={nowKey}
            who="both"
            onPast={() => go('past')}
            // An approved lesson goes straight to checkout; the others open My requests.
            onPress={(e) =>
              e.kind === 'approved' && e.request && e.start >= nowKey && !unconfirmed ? goToCheckout(e.request.id) : go('requests')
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
              <FamilyCalendar
                familyId={familyId}
                actions={(e, close) => (
                  <FamilyActions event={e} swimmers={swimmers ?? []} swimmerId={swimmer?.id} onRequest={request} close={close} unconfirmed={unconfirmed} />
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
            <InstructorMatches familyId={familyId} openBy={openBy} onSeeTimes={(id) => go('book', id)} />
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
            {unconfirmed && <MembershipNotice />}
            {swimmers && swimmers.length > 1 && (
              <Segmented
                stretch={!docked}
                options={swimmers.map((s) => ({ value: s.id, label: `Booking for ${s.name.split(' ')[0]}` }))}
                value={swimmer?.id}
                onChange={setSwimmerId}
              />
            )}
            {partial && (
              <ThemedText type="small" accessibilityRole="alert" style={{ color: theme.danger }}>
                {partial}
              </ThemedText>
            )}
            <FamilyCalendar
              key={chosenInstructor}
              familyId={familyId}
              pickInstructor
              initialInstructorId={chosenInstructor}
              actions={(e, close) => (
                <FamilyActions event={e} swimmers={swimmers ?? []} swimmerId={swimmer?.id} onRequest={request} close={close} unconfirmed={unconfirmed} />
              )}
            />
            {!unconfirmed && (
              <Disclosure title="No time that works? Ask any eligible instructor">
                <AskAnyInstructor key={swimmer?.id} familyId={familyId} swimmer={swimmer} />
              </Disclosure>
            )}
          </>
        ) : (
          <>
            <OffersForYou familyId={familyId} />
            {myRequests && myRequests.length === 0 && (
              <EmptyState
                title="No requests yet."
                hint="Pick an open time and ask for it. You’ll follow it here."
                action={unconfirmed ? undefined : { label: 'Book a lesson', onPress: () => go('book') }}
              />
            )}
            {!!ahead.length && requestBoxes('Requests', ahead)}
            {!!over.length && (
              <Section title="Past and cancelled">
                {requestBoxes('Past and cancelled requests', over)}
              </Section>
            )}
          </>
        )}
      </TabPanel>
    </Screen>
  );

  function requestBoxes(label: string, rows: TimedRequest[]) {
    const waits = ({ request: r, over: isOver }: TimedRequest) => !isOver && (r.status === 'pending' || r.status === 'approved');
    const note = (r: TimedRequest['request']) => {
      if (r.denialReason) return r.denialReason;
      if (r.pickedUpAt) return 'An instructor picked this up';
      if (!r.preferredTimes || r.slotId) return '';
      return r.status === 'pending' ? `Waiting for an instructor (${r.preferredTimes})` : r.preferredTimes;
    };
    return (
      <RecordBoxes
        label={label}
        rows={rows}
        rowKey={(t) => t.request.id}
        rowName={(t) => (t.when ? formatWhen(t.when) : 'the request with no set time')}
        fields={[
          { title: 'When', cell: (t) => (t.when ? formatWhen(t.when) : 'No set time') },
          { title: 'Swimmer', cell: (t) => swimmers?.find((s) => s.id === t.request.swimmerId)?.name.split(' ')[0] },
          { title: 'Instructor', cell: (t) => instructorName(t.request.instructorId) },
          {
            title: 'Lesson',
            cell: ({ request: r }) =>
              `${r.lengthMinutes} min ${LESSON_TYPE_LABEL[r.lessonType ?? 'private'].toLowerCase()}, ${r.bookingType === 'recurring' ? 'every week' : 'one time'}`,
          },
          ...(rows.some((t) => note(t.request)) ? [{ title: 'Note', cell: (t: TimedRequest) => note(t.request) }] : []),
          { title: 'Status', corner: true, cell: (t) => <StatusPill status={t.status} /> },
        ]}
        // An approved lesson opens on its own: it's waiting for the family to book it.
        startOpen={(t) => waits(t) && t.request.status === 'approved'}
        detail={
          rows.some(waits)
            ? (t) =>
                waits(t) && (
                  <ButtonRow>
                    {t.request.status === 'approved' && !unconfirmed && <Button title="Book it" onPress={() => goToCheckout(t.request.id)} />}
                    <WithdrawRequest requestId={t.request.id} />
                  </ButtonRow>
                )
            : undefined
        }
      />
    );
  }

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

/** The open times anyone can request and the family's own lessons. */
function FamilyCalendar({ familyId, ...calendar }: { familyId: string } & Pick<EventCalendarProps, 'pickInstructor' | 'initialInstructorId' | 'actions'>) {
  const { events, loading, paging } = useClubCalendar('family', familyId, calendar.initialInstructorId);
  return (
    <EventCalendar
      {...calendar}
      events={events}
      loading={loading}
      paging={paging}
      kinds={['open', 'pending', 'approved', 'booked']}
      showPeople={(e) => !!e.mine}
    />
  );
}

function FamilyActions({
  event,
  swimmers,
  swimmerId,
  onRequest,
  close,
  unconfirmed,
}: {
  event: CalendarEvent;
  swimmers: Swimmer[];
  /** Who is picked to start with. */
  swimmerId?: string;
  onRequest: (e: CalendarEvent, who: Swimmer[]) => Promise<unknown>;
  close: () => void;
  /** Waiting for a manager to confirm the membership: no booking yet. */
  unconfirmed?: boolean;
}) {
  const [picked, setPicked] = useState<string[]>(swimmerId ? [swimmerId] : []);
  const { busy, error, run, setError } = useAction();
  const who = swimmers.filter((s) => picked.includes(s.id));

  if (event.kind === 'open' && unconfirmed) return <MembershipNotice compact />;
  if (event.kind === 'open') {
    // Only the dates still ahead: those are the ones a booking now covers and is charged for.
    const weeks = event.slot.bookingType === 'recurring' ? lessonsAhead(event.slot) : [];
    // Two of the family's swimmers can share a semi-private lesson that still has both places.
    const together = event.slot.lessonType === 'semi-private' && event.spotsLeft >= 2;
    const options = swimmers.map((s) => ({ value: s.id, label: s.name.split(' ')[0] }));
    // A waitlist family claims a one-time opening; a manager approves the claim.
    const verb = who.some((s) => s.onWaitlist) && event.slot.bookingType === 'one-time' ? 'Claim this opening' : 'Request this time';
    const choose = (id: string) => {
      setError(undefined);
      if (!together) return setPicked([id]);
      setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id].slice(-event.spotsLeft)));
    };
    return (
      <>
        {weeks.length > 0 && (
          <ThemedText type="small" themeColor="textSecondary">
            {weeks.length} lessons, priced per lesson: {weeks.map((w) => `${shortDay(w.start)}${w.moved ? ' (moved)' : ''}`).join(', ')}
          </ThemedText>
        )}
        {swimmers.length > 1 && (
          <View style={{ gap: Spacing.one }}>
            <ThemedText type="smallBold">{together ? 'Who is it for? Pick one or two' : 'Who is it for?'}</ThemedText>
            {together ? (
              <Chips options={options} values={picked} onChange={choose} disabled={!!busy} />
            ) : (
              <Chips options={options} value={picked[0]} onChange={choose} disabled={!!busy} />
            )}
          </View>
        )}
        <Button
          title={busy ? 'Sending…' : `${verb}${who.length ? ` for ${who.map((s) => shortName(s.name)).join(' and ')}` : ''}`}
          disabled={!!busy || !who.length}
          onPress={() => void run('request', () => onRequest(event, who))}
        />
        <ThemedText type="small" themeColor="textSecondary">
          Nothing to pay yet. A manager approves it first, then you book it.
        </ThemedText>
        <ErrorText>{error}</ErrorText>
      </>
    );
  }
  if (event.kind === 'pending') {
    return event.request ? <WithdrawRequest requestId={event.request.id} onDone={close} /> : null;
  }
  if (event.kind === 'approved' && event.request) {
    const id = event.request.id;
    if (unconfirmed) {
      return (
        <>
          <MembershipNotice compact />
          <WithdrawRequest requestId={id} onDone={close} />
        </>
      );
    }
    return (
      <>
        <Button
          title="Book it"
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
  if (event.kind === 'booked' && event.mine && event.start >= pacificNow()) {
    const booked = event.requests.filter((r) => r.status === 'confirmed' && swimmers.some((s) => s.id === r.swimmerId));
    return (
      <>
        <Button title="Add to Google Calendar" variant="secondary" onPress={() => openInGoogleCalendar(event)} />
        {/* Two of the family's swimmers can share a semi-private lesson: each is cancelled on its own. */}
        {booked.map((r) => (
          <CancelMyLesson
            key={r.id}
            request={r}
            slot={event.slot}
            name={booked.length > 1 ? shortName(swimmers.find((s) => s.id === r.swimmerId)?.name) : undefined}
            onDone={close}
          />
        ))}
      </>
    );
  }
  return null;
}

function goToCheckout(requestId: string) {
  router.push({ pathname: '/family/checkout', params: { requestId } });
}
