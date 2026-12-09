import { Alert } from 'react-native';

import { Button, Card, formatWhen, Screen, Section, StatusPill } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { createSlot, getInstructor, getRequests, getSlots } from '@/data/api';
import { SAMPLE_INSTRUCTOR_ID } from '@/data/session';
import { useData } from '@/data/use-data';

/**
 * Instructor home. Shows this instructor's slots and requests.
 * Next task (instructor/slot-editor): replace the quick-add button with a
 * real one-time slot editor screen (date, time, 30/60 min, note).
 */
export default function InstructorHome() {
  const { data: me } = useData(() => getInstructor(SAMPLE_INSTRUCTOR_ID));
  const { data: slots, loading } = useData(() => getSlots({ instructorId: SAMPLE_INSTRUCTOR_ID }));
  const { data: requests } = useData(() => getRequests({ instructorId: SAMPLE_INSTRUCTOR_ID }));

  async function quickAddSlot() {
    // Sample: next Saturday-ish slot at 10:00 so it shows up in the family view.
    const start = new Date('2027-01-16T10:00:00');
    await createSlot({
      instructorId: SAMPLE_INSTRUCTOR_ID,
      start: start.toISOString(),
      lengthMinutes: 30,
      bookingType: 'one-time',
      note: 'Added from the instructor view',
    });
    Alert.alert('Slot opened', 'It now shows in the family view.');
  }

  return (
    <Screen>
      <ThemedText type="subtitle">Hi, {me?.name ?? '…'}</ThemedText>

      <Button title="Open a sample one-time slot" onPress={quickAddSlot} />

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
