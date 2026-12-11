import { useState } from 'react';

import { Card, formatWhen, Screen, Section, StatusPill } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { createRequest, getInstructors, getRequests, getSlots, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { useSession } from '@/features/auth/session';
import { dateKey, fromKey, groupByDay, rangeLabel, step, type CalendarMode } from '@/features/family/calendar';
import { DayView, ModeSwitch, MonthView, RangeHeader, WeekView } from '@/features/family/calendar-views';
import type { Slot } from '@/types/booking';

/**
 * Family home. Browse open lesson times by day, week or month, request one for
 * your swimmer, and track the status of your requests.
 */
export default function FamilyHome() {
  // The root layout only shows this screen to a signed-in family.
  const session = useSession();
  const familyId = session?.accountId ?? '';
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const { data: openSlots, loading } = useData(() => getSlots({ status: 'open' }));
  const { data: allSlots } = useData(() => getSlots());
  const { data: instructors } = useData(() => getInstructors());
  const { data: myRequests } = useData(() => getRequests({ familyId }), [familyId]);

  const [mode, setMode] = useState<CalendarMode>('week');
  const [pickedDate, setPickedDate] = useState<Date>();

  const swimmer = swimmers?.[0];
  const instructorName = (id?: string) => instructors?.find((i) => i.id === id)?.name ?? 'Any instructor';
  const byDay = groupByDay(openSlots ?? []);

  // Until the family moves the calendar, start on the first upcoming opening.
  const todayKey = dateKey(new Date());
  const firstOpening = [...byDay.keys()].find((k) => k >= todayKey);
  const anchor = pickedDate ?? (firstOpening ? fromKey(firstOpening) : new Date());

  function request(slot: Slot) {
    if (!swimmer) return;
    createRequest({
      familyId,
      swimmerId: swimmer.id,
      slotId: slot.id,
      path: swimmer.assignedInstructorId ? 'assigned-back-to-back' : 'waitlist-drop-in',
      bookingType: slot.bookingType,
      lengthMinutes: slot.lengthMinutes,
    });
  }

  function openDay(day: Date) {
    setPickedDate(day);
    setMode('day');
  }

  const slotProps = { instructorName, onRequest: request, canRequest: !!swimmer };
  const slotTime = (slotId?: string) => allSlots?.find((s) => s.id === slotId)?.start;

  return (
    <Screen>
      <ThemedText type="subtitle">Swim lessons</ThemedText>
      {session && <ThemedText>Signed in as {session.displayName}</ThemedText>}
      {swimmer && <ThemedText themeColor="textSecondary">Booking for {swimmer.name}</ThemedText>}

      <Section title="Open lesson times">
        <ModeSwitch mode={mode} onChange={setMode} />
        <RangeHeader
          label={rangeLabel(anchor, mode)}
          onPrev={() => setPickedDate(step(anchor, mode, -1))}
          onNext={() => setPickedDate(step(anchor, mode, 1))}
        />
        {loading && !openSlots && <ThemedText>Loading…</ThemedText>}
        {mode === 'day' && <DayView slots={byDay.get(dateKey(anchor)) ?? []} {...slotProps} />}
        {mode === 'week' && <WeekView anchor={anchor} byDay={byDay} onPickDay={openDay} {...slotProps} />}
        {mode === 'month' && <MonthView anchor={anchor} byDay={byDay} onPickDay={openDay} />}
      </Section>

      <Section title="My requests">
        {myRequests?.length === 0 && <ThemedText type="small">No requests yet.</ThemedText>}
        {myRequests?.map((r) => {
          const when = slotTime(r.slotId);
          return (
            <Card key={r.id}>
              {when && <ThemedText type="smallBold">{formatWhen(when)}</ThemedText>}
              <ThemedText type="small">
                {instructorName(r.instructorId)} · {r.lengthMinutes} min · {r.bookingType}
              </ThemedText>
              <StatusPill status={r.status} />
              {r.denialReason && <ThemedText type="small">Reason: {r.denialReason}</ThemedText>}
            </Card>
          );
        })}
      </Section>
    </Screen>
  );
}
