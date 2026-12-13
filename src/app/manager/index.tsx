import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Card, formatWhen, Screen, Section, StatusPill } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import {
  approveRequest,
  BACKEND,
  denyRequest,
  getInstructors,
  getRequests,
  getSlots,
  getSwimmers,
  resetSampleData,
} from '@/data/api';
import { useData } from '@/data/use-data';
import { EventCalendar } from '@/features/calendar/event-calendar';
import { useCalendarEvents } from '@/features/calendar/use-calendar-events';
import { ManagerCalendarActions } from '@/features/manager/calendar-actions';
import { ErrorText, Field } from '@/features/manager/field';
import { RecordsCard } from '@/features/records/records-card';
import type { Request } from '@/types/booking';

/** Manager home. Review the request queue: approve, or deny with a reason. */
export default function ManagerHome() {
  const { data: requests, loading } = useData(() => getRequests());
  const { data: instructors } = useData(() => getInstructors());
  const { data: swimmers } = useData(() => getSwimmers());
  const { data: slots } = useData(() => getSlots());
  const { events, loading: eventsLoading } = useCalendarEvents('manager', '');
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string>();

  const name = (list: { id: string; name: string }[] | undefined, id?: string) =>
    list?.find((x) => x.id === id)?.name ?? 'Any instructor';
  const when = (r: Request) => {
    const slot = slots?.find((s) => s.id === r.slotId);
    return slot ? formatWhen(slot.start) : 'No set time';
  };

  const pending = requests?.filter((r) => r.status === 'pending') ?? [];
  const decided = requests?.filter((r) => r.status !== 'pending') ?? [];

  async function reset() {
    setResetError(undefined);
    setResetting(true);
    try {
      await resetSampleData();
    } catch (e) {
      setResetError((e as Error).message);
    } finally {
      setResetting(false);
    }
  }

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
        {!loading && pending.length === 0 && <ThemedText type="small">Nothing waiting for review.</ThemedText>}
        {pending.map((r) => (
          <PendingCard
            key={r.id}
            request={r}
            title={name(swimmers, r.swimmerId)}
            detail={`${name(instructors, r.instructorId)} · ${when(r)} · ${r.lengthMinutes} min · ${r.bookingType}`}
          />
        ))}
      </Section>

      <Section title="Decided">
        {decided.map((r) => (
          <Card key={r.id}>
            <ThemedText type="small">
              {name(swimmers, r.swimmerId)} · {name(instructors, r.instructorId)} · {when(r)}
            </ThemedText>
            <StatusPill status={r.status} />
            {r.denialReason && <ThemedText type="small">Reason: {r.denialReason}</ThemedText>}
          </Card>
        ))}
      </Section>

      <Section title="Staff">
        <Button title="Add an instructor" variant="secondary" onPress={() => router.push('/manager/add-instructor')} />
      </Section>

      <RecordsCard />

      <Section title="Testing">
        <ThemedText type="small">
          {BACKEND === 'supabase'
            ? 'Connected to the shared test database. Changes are saved and everyone sees them.'
            : 'Using in-memory sample data. Reloading the app resets it.'}
        </ThemedText>
        <Button
          title={resetting ? 'Resetting…' : 'Reset sample data'}
          variant="secondary"
          disabled={resetting}
          onPress={reset}
        />
        <ErrorText>{resetError}</ErrorText>
      </Section>
    </Screen>
  );
}

/** One pending request. Deny opens a reason box; the reason is required. */
function PendingCard({ request, title, detail }: { request: Request; title: string; detail: string }) {
  const [denying, setDenying] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function run(action: () => Promise<unknown>) {
    setError(undefined);
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function deny() {
    if (!reason.trim()) {
      setError('Write a reason. The family will see it.');
      return;
    }
    run(() => denyRequest(request.id, reason));
  }

  return (
    <Card>
      <ThemedText type="smallBold">{title}</ThemedText>
      <ThemedText type="small">
        {detail} · {request.path}
      </ThemedText>
      {!denying ? (
        <>
          <Button title="Approve" disabled={busy} onPress={() => run(() => approveRequest(request.id))} />
          <Button title="Deny…" variant="secondary" disabled={busy} onPress={() => setDenying(true)} />
        </>
      ) : (
        <>
          <Field
            label="Reason for the family (required)"
            value={reason}
            onChangeText={setReason}
            placeholder="e.g. The coach is full that week"
            multiline
          />
          <Button title={busy ? 'Denying…' : 'Deny request'} disabled={busy} onPress={deny} />
          <Button title="Back" variant="secondary" disabled={busy} onPress={() => setDenying(false)} />
        </>
      )}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}
