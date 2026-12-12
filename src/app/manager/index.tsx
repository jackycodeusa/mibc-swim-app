import { Button, Card, Screen, Section, StatusPill } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { approveRequest, denyRequest, getInstructors, getRequests, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { EventCalendar } from '@/features/calendar/event-calendar';
import { useCalendarEvents } from '@/features/calendar/use-calendar-events';
import { ManagerCalendarActions } from '@/features/manager/calendar-actions';

/** Manager home. Review the request queue and approve or deny. */
export default function ManagerHome() {
  const { data: requests, loading } = useData(() => getRequests());
  const { data: instructors } = useData(() => getInstructors());
  const { data: swimmers } = useData(() => getSwimmers());
  const { events, loading: eventsLoading } = useCalendarEvents('manager', '');

  const name = (list: { id: string; name: string }[] | undefined, id?: string) =>
    list?.find((x) => x.id === id)?.name ?? 'Any instructor';

  const pending = requests?.filter((r) => r.status === 'pending') ?? [];
  const decided = requests?.filter((r) => r.status !== 'pending') ?? [];

  return (
    <Screen wide>
      <Section title="All lessons" hint="Every instructor's times. Click one to see who is enrolled and approve or deny it.">
        <EventCalendar
          events={events}
          loading={eventsLoading}
          showPeople={() => true}
          actions={(e) => <ManagerCalendarActions event={e} />}
        />
      </Section>

      <ThemedText type="subtitle">Request queue</ThemedText>

      <Section title={`Pending (${pending.length})`}>
        {loading && !requests && <ThemedText>Loading…</ThemedText>}
        {pending.map((r) => (
          <Card key={r.id}>
            <ThemedText type="smallBold">{name(swimmers, r.swimmerId)}</ThemedText>
            <ThemedText type="small">
              {name(instructors, r.instructorId)} · {r.lengthMinutes} min · {r.bookingType} · {r.path}
            </ThemedText>
            <Button title="Approve" onPress={() => approveRequest(r.id)} />
            <Button
              title="Deny (sample reason)"
              variant="secondary"
              onPress={() => denyRequest(r.id, 'Slot no longer available (sample reason)')}
            />
          </Card>
        ))}
      </Section>

      <Section title="Decided">
        {decided.map((r) => (
          <Card key={r.id}>
            <ThemedText type="small">
              {name(swimmers, r.swimmerId)} · {name(instructors, r.instructorId)}
            </ThemedText>
            <StatusPill status={r.status} />
          </Card>
        ))}
      </Section>
    </Screen>
  );
}
