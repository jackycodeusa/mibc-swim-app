import { router } from 'expo-router';
import { useState } from 'react';

import { StyleSheet, View } from 'react-native';

import {
  Button,
  formatWhen,
  List,
  ListRow,
  PageTop,
  Screen,
  Section,
  StatusPill,
} from '@/components/basics';
import { TabPanel } from '@/components/motion';
import { useSection } from '@/components/sidebar';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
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
import { useSession } from '@/features/auth/session';
import { EventCalendar } from '@/features/calendar/event-calendar';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { useCalendarEvents } from '@/features/calendar/use-calendar-events';
import { ManagerCalendarActions } from '@/features/manager/calendar-actions';
import { ErrorText, Field } from '@/features/manager/field';
import { RecordsCard } from '@/features/records/records-card';
import { ManagerBilling } from '@/features/billing/manager-billing';
import { ClubMembersPanel } from '@/features/members/club-members';
import { AllFeedback } from '@/features/notes/notes';
import { ManagerTrades } from '@/features/trades/manager-trades';
import { ManagerVouchers } from '@/features/vouchers/manager-vouchers';
import { OffersPanel } from '@/features/manager/offers-panel';
import { CardGrid, InstructorCard } from '@/features/manager/instructor-card';
import { MANAGER_SECTIONS, type ManagerSection } from '@/features/navigation/role-nav';
import { useTheme } from '@/hooks/use-theme';
import type { Instructor, Request } from '@/types/booking';

/**
 * Manager home. The sidebar keeps one job on screen at a time: the request
 * queue (approve, or deny with a reason), decided requests, offers, every
 * lesson on a calendar, coach vouchers, records, staff and test data.
 */
export default function ManagerHome() {
  const { data: requests, loading } = useData(() => getRequests());
  const { data: instructors } = useData(() => getInstructors());
  const { data: swimmers } = useData(() => getSwimmers());
  const { data: slots } = useData(() => getSlots());
  const { events, loading: eventsLoading } = useCalendarEvents('manager', '');
  const session = useSession();
  const tab = useSection<ManagerSection>('requests');
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string>();

  const name = (list: { id: string; name: string }[] | undefined, id?: string) =>
    list?.find((x) => x.id === id)?.name ?? 'Any instructor';
  const when = (r: Request) => {
    const slot = slots?.find((s) => s.id === r.slotId);
    return slot ? formatWhen(slot.start) : 'No set time';
  };
  const extra = (r: Request) =>
    [
      r.lessonType === 'semi-private' && 'semi-private',
      r.pickedUpAt && `picked up by ${name(instructors, r.instructorId)}`,
      !r.slotId && r.preferredTimes && `works for them: ${r.preferredTimes}`,
    ]
      .filter(Boolean)
      .map((x) => ` · ${x}`)
      .join('');

  const pending = requests?.filter((r) => r.status === 'pending') ?? [];
  const decided = requests?.filter((r) => r.status !== 'pending') ?? [];

  // One card per instructor with their waiting requests, busiest first, then
  // a card for requests any eligible instructor can take (if there are any).
  const groups = [
    ...(instructors ?? []).map((instructor) => ({
      instructor: instructor as Instructor | undefined,
      items: pending.filter((r) => r.instructorId === instructor.id),
    })),
    { instructor: undefined, items: pending.filter((r) => !r.instructorId) },
  ]
    .filter((g) => g.instructor || g.items.length)
    .sort((a, b) => b.items.length - a.items.length);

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
      {tab === 'requests' && (
        <PageTop
          title={`Hi, ${session?.displayName.split(' ')[0] ?? 'there'}`}
          subtitle={
            pending.length
              ? `${pending.length} request${pending.length === 1 ? '' : 's'} waiting for review`
              : 'All caught up'
          }
        />
      )}

      <TabPanel index={MANAGER_SECTIONS.findIndex((s) => s.key === tab)}>
        {tab === 'offers' && <OffersPanel />}
        {tab === 'trades' && <ManagerTrades />}
        {tab === 'billing' && <ManagerBilling />}
        {tab === 'members' && <ClubMembersPanel />}
        {tab === 'feedback' && <AllFeedback />}

        {tab === 'requests' && (
          <>
            {loading && !requests && <ThemedText themeColor="textSecondary">Loading…</ThemedText>}
            {!(loading && !requests) && (
              <CardGrid>
                {groups.map(({ instructor, items }) => (
                  <InstructorCard key={instructor?.id ?? 'any'} instructor={instructor} waiting={items.length}>
                    {items.map((r, i) => (
                      <PendingRow
                        key={r.id}
                        first={i === 0}
                        request={r}
                        title={name(swimmers, r.swimmerId)}
                        detail={`${when(r)} · ${r.lengthMinutes} min · ${r.bookingType === 'recurring' ? 'weekly' : 'one-time'}${extra(r)}`}
                      />
                    ))}
                  </InstructorCard>
                ))}
              </CardGrid>
            )}
          </>
        )}

        {tab === 'decided' && (
          <Section title={`Decided (${decided.length})`} hint="Requests you or another manager approved or denied.">
            <List empty="Nothing decided yet.">
              {decided.map((r, i) => (
                <ListRow
                  key={r.id}
                  first={i === 0}
                  title={name(swimmers, r.swimmerId)}
                  detail={`${name(instructors, r.instructorId)} · ${when(r)}${r.denialReason ? ` · Reason: ${r.denialReason}` : ''}`}
                  right={<StatusPill status={r.status} />}
                />
              ))}
            </List>
          </Section>
        )}

        {tab === 'calendar' && (
          <EventCalendar
            events={events}
            loading={eventsLoading}
            showPeople={() => true}
            actions={(e) => <ManagerCalendarActions event={e} />}
          />
        )}

        {tab === 'vouchers' && <ManagerVouchers />}

        {tab === 'records' && (
          <Section title="All records">
            <RecordsCard />
          </Section>
        )}

        {tab === 'staff' && (
          <Section title={`Instructors (${instructors?.length ?? 0})`}>
            <List empty="No instructors yet.">
              {instructors?.map((i, n) => (
                <ListRow
                  key={i.id}
                  first={n === 0}
                  title={i.name}
                  detail={`${i.levelsTaught.map((l) => LEVEL_LABEL[l]).join(', ')}${i.active ? '' : ' · inactive'}`}
                />
              ))}
            </List>
            <View style={styles.narrowButton}>
              <Button title="Add an instructor" variant="secondary" onPress={() => router.push('/manager/add-instructor')} />
            </View>
          </Section>
        )}

        {tab === 'test-data' && (
          <Section title="Test data">
            <ThemedText type="small" themeColor="textSecondary">
              {BACKEND === 'supabase'
                ? 'Connected to the shared test database. Changes are saved and everyone sees them.'
                : 'Using in-memory sample data. Reloading the app resets it.'}
            </ThemedText>
            <View style={styles.narrowButton}>
              <Button
                title={resetting ? 'Resetting…' : 'Reset sample data'}
                variant="secondary"
                disabled={resetting}
                onPress={reset}
              />
            </View>
            <ErrorText>{resetError}</ErrorText>
          </Section>
        )}
      </TabPanel>
    </Screen>
  );
}

/** One pending request. Deny opens a reason box; the reason is required. */
function PendingRow({
  request,
  title,
  detail,
  first,
}: {
  request: Request;
  title: string;
  detail: string;
  first?: boolean;
}) {
  const theme = useTheme();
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
    <View
      style={[
        styles.item,
        !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.backgroundSelected },
      ]}>
      <ThemedText type="smallBold">{title}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {detail}
      </ThemedText>
      {denying ? (
        <>
          <Field
            label="Reason for the family (required)"
            value={reason}
            onChangeText={setReason}
            placeholder="e.g. The coach is full that week"
            multiline
          />
          <View style={styles.actions}>
            <Button title="Back" variant="secondary" disabled={busy} onPress={() => setDenying(false)} />
            <Button title={busy ? 'Denying…' : 'Deny request'} disabled={busy} onPress={deny} />
          </View>
        </>
      ) : (
        <View style={styles.actions}>
          <Button title="Deny…" variant="secondary" disabled={busy} onPress={() => setDenying(true)} />
          <Button title="Approve" disabled={busy} onPress={() => run(() => approveRequest(request.id))} />
        </View>
      )}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { gap: Spacing.one, paddingTop: Spacing.two + Spacing.one },
  actions: { flexDirection: 'row', gap: Spacing.two, justifyContent: 'flex-end', marginTop: Spacing.two },
  narrowButton: { alignSelf: 'flex-start', minWidth: 220 },
});
