import { router } from 'expo-router';

import { Button, Card, formatWhen, Screen, Section, StatusPill } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { getInstructor, getRequests, getSlots } from '@/data/api';
import { SAMPLE_INSTRUCTOR_ID } from '@/data/session';
import { useData } from '@/data/use-data';

/**
 * Instructor home. Shows this instructor's slots and requests.
 */
export default function InstructorHome() {
  const { data: me } = useData(() => getInstructor(SAMPLE_INSTRUCTOR_ID));
  const { data: slots, loading } = useData(() => getSlots({ instructorId: SAMPLE_INSTRUCTOR_ID }));
  const { data: requests } = useData(() => getRequests({ instructorId: SAMPLE_INSTRUCTOR_ID }));

  return (
    <Screen>
      <ThemedText type="subtitle">Hi, {me?.name ?? '…'}</ThemedText>

      <Button title="Open a one-time slot" onPress={() => router.push('/instructor/slot-editor')} />

      <Section title="My slots">
        {loading && !slots && <ThemedText>Loading…</ThemedText>}
        {slots?.map((slot) => (
          <Card key={slot.id}>
            <ThemedText type="smallBold">{formatWhen(slot.start)}</ThemedText>
            <ThemedText type="small">
              {slot.lengthMinutes} min · {slot.bookingType}
              {slot.note ? ` · ${slot.note}` : ''}
            </ThemedText>
            <StatusPill status={slot.status} />
          </Card>
        ))}
      </Section>

      <Section title="Requests for me">
        {requests?.length === 0 && <ThemedText type="small">No requests yet.</ThemedText>}
        {requests?.map((r) => (
          <Card key={r.id}>
            <ThemedText type="small">
              Swimmer {r.swimmerId} · {r.lengthMinutes} min · {r.bookingType}
            </ThemedText>
            <StatusPill status={r.status} />
          </Card>
        ))}
      </Section>
    </Screen>
  );
}
