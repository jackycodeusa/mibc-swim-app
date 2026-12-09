import { Button, Card, formatWhen, Screen, Section, StatusPill } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { createRequest, getInstructors, getRequests, getSlots, getSwimmers } from '@/data/api';
import { SAMPLE_FAMILY_ID } from '@/data/session';
import { useData } from '@/data/use-data';

/** Family home. Request an open slot for a sample swimmer and track status. */
export default function FamilyHome() {
  const { data: swimmers } = useData(() => getSwimmers({ familyId: SAMPLE_FAMILY_ID }));
  const { data: openSlots, loading } = useData(() => getSlots({ status: 'open' }));
  const { data: instructors } = useData(() => getInstructors());
  const { data: myRequests } = useData(() => getRequests({ familyId: SAMPLE_FAMILY_ID }));

  const swimmer = swimmers?.[0];
  const instructorName = (id?: string) => instructors?.find((i) => i.id === id)?.name ?? 'Any instructor';

  return (
    <Screen>
      <ThemedText type="subtitle">Swim lessons</ThemedText>
      {swimmer && <ThemedText themeColor="textSecondary">Booking for {swimmer.name}</ThemedText>}

      <Section title="Open slots">
        {loading && !openSlots && <ThemedText>Loading…</ThemedText>}
        {openSlots?.length === 0 && <ThemedText type="small">No open slots right now.</ThemedText>}
        {openSlots?.map((slot) => (
          <Card key={slot.id}>
            <ThemedText type="smallBold">{formatWhen(slot.start)}</ThemedText>
            <ThemedText type="small">
              {instructorName(slot.instructorId)} · {slot.lengthMinutes} min · {slot.bookingType}
            </ThemedText>
            <Button
              title="Request this slot"
              disabled={!swimmer}
              onPress={() =>
                swimmer &&
                createRequest({
                  familyId: SAMPLE_FAMILY_ID,
                  swimmerId: swimmer.id,
                  slotId: slot.id,
                  path: swimmer.assignedInstructorId ? 'assigned-back-to-back' : 'waitlist-drop-in',
                  bookingType: slot.bookingType,
                  lengthMinutes: slot.lengthMinutes,
                })
              }
            />
          </Card>
        ))}
      </Section>

      <Section title="My requests">
        {myRequests?.length === 0 && <ThemedText type="small">No requests yet.</ThemedText>}
        {myRequests?.map((r) => (
          <Card key={r.id}>
            <ThemedText type="small">
              {instructorName(r.instructorId)} · {r.lengthMinutes} min · {r.bookingType}
            </ThemedText>
            <StatusPill status={r.status} />
            {r.denialReason && <ThemedText type="small">Reason: {r.denialReason}</ThemedText>}
          </Card>
        ))}
      </Section>
    </Screen>
  );
}
