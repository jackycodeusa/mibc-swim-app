import { router } from 'expo-router';
import { useState } from 'react';

import { StyleSheet, View } from 'react-native';

import {
  Button,
  EmptyState,
  formatWhen,
  Screen,
  Section,
  StatusPill,
} from '@/components/basics';
import { Hero } from '@/components/hero';
import { RecordBoxes } from '@/components/record-boxes';
import { matchesSearch, SearchBox } from '@/components/controls';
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
import { EventCalendar } from '@/features/calendar/event-calendar';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { GoogleCalendarBar } from '@/features/google/calendar-bar';
import { useCalendarEvents } from '@/features/calendar/use-calendar-events';
import { ManagerCalendarActions } from '@/features/manager/calendar-actions';
import { ErrorText, Field } from '@/features/manager/field';
import { ManagerList } from '@/features/manager/manager-list';
import { NeedsAttention } from '@/features/manager/needs-attention';
import { pacificNow } from '@/features/calendar/dates';
import { splitRequests, type TimedRequest } from '@/features/scheduling/request-timing';
import { RecordsCard } from '@/features/records/records-card';
import { ManagerBilling } from '@/features/billing/manager-billing';
import { ClubMembersPanel } from '@/features/members/club-members';
import { DeletedAccountsPanel } from '@/features/members/deleted-accounts';
import { ResetPassword } from '@/features/members/reset-password';
import { FamilyDirectory, InstructorDirectory } from '@/features/directory/directory';
import { AllFeedback } from '@/features/notes/notes';
import { ManagerTrades } from '@/features/trades/manager-trades';
import { ManagerVouchers } from '@/features/vouchers/manager-vouchers';
import { OffersPanel } from '@/features/manager/offers-panel';
import { ManagerPoints } from '@/features/points/points';
import { ManagerPrograms } from '@/features/programs/programs';
import { WaitlistPanel } from '@/features/waitlist/waitlist-panel';
import { CardGrid, InstructorCard } from '@/features/manager/instructor-card';
import { openSection } from '@/features/navigation/go';
import { MANAGER_SECTIONS, type ManagerSection } from '@/features/navigation/role-nav';
import { Tag } from '@/features/vouchers/tag';
import { setupUnfinished } from '@/features/setup/checks';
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
  const tab = useSection<ManagerSection>('requests', MANAGER_SECTIONS);
  const [resetting, setResetting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [resetError, setResetError] = useState<string>();

  const name = (list: { id: string; name: string }[] | undefined, id?: string) =>
    list?.find((x) => x.id === id)?.name ?? 'Any instructor';
  const when = (r: Request) => {
    const slot = slots?.find((s) => s.id === r.slotId);
    return slot ? formatWhen(slot.start) : 'No set time';
  };
  const extra = (r: Request) =>
    [
      `${r.lengthMinutes} min ${r.lessonType === 'semi-private' ? 'semi-private' : 'private'}, ${r.bookingType === 'recurring' ? 'every week' : 'one time'}`,
      r.pickedUpAt && `Picked up by ${name(instructors, r.instructorId)}`,
      !r.slotId && r.preferredTimes && `Works for them: ${r.preferredTimes}`,
    ]
      .filter(Boolean)
      .join('\n');
  // Each page keeps its own search, so a search typed on one page never hides things on another.
  const [queries, setQueries] = useState<Partial<Record<ManagerSection, string>>>({});
  const query = queries[tab] ?? '';
  const setQuery = (q: string) => setQueries((all) => ({ ...all, [tab]: q }));

  const pending = requests?.filter((r) => r.status === 'pending') ?? [];
  const decided = requests?.filter((r) => r.status !== 'pending') ?? [];

  const found = splitRequests(
    decided.filter((r) => matchesSearch(query, name(swimmers, r.swimmerId), name(instructors, r.instructorId))),
    slots,
    pacificNow(),
  );
  const decidedBoxes = (label: string, rows: TimedRequest[]) => (
    <RecordBoxes
      label={label}
      rows={rows}
      rowKey={(t) => t.request.id}
      rowName={(t) => name(swimmers, t.request.swimmerId)}
      fields={[
        { title: 'Swimmer', cell: (t) => name(swimmers, t.request.swimmerId) },
        { title: 'Instructor', cell: (t) => name(instructors, t.request.instructorId) },
        { title: 'When', cell: (t) => (t.when ? formatWhen(t.when) : 'No set time') },
        { title: 'Lesson', cell: (t) => extra(t.request) },
        { title: 'Reason', cell: (t) => t.request.denialReason ?? '' },
        { title: 'Status', corner: true, cell: (t) => <StatusPill status={t.status} /> },
      ]}
    />
  );

  // One card per instructor with their waiting requests, busiest first, then
  // a card for requests any eligible instructor can take (if there are any).
  const groups = [
    ...(instructors ?? []).map((instructor) => ({
      instructor: instructor as Instructor | undefined,
      items: pending.filter((r) => r.instructorId === instructor.id),
    })),
    { instructor: undefined, items: pending.filter((r) => !r.instructorId) },
  ]
    // Brand-new instructors still doing first-time setup only show once they have requests.
    // Only cards with something to decide; the Instructors page lists everyone.
    .filter((g) => g.items.length)
    // The search box only shows with more than 3 requests; with fewer, nothing is filtered.
    .filter((g) => pending.length <= 3 || matchesSearch(query, g.instructor?.name ?? 'Any instructor', ...g.items.map((r) => name(swimmers, r.swimmerId))))
    .sort((a, b) => b.items.length - a.items.length);

  async function reset() {
    setResetError(undefined);
    setResetDone(false);
    setResetting(true);
    try {
      await resetSampleData();
      setConfirmReset(false);
      setResetDone(true);
    } catch (e) {
      setResetError((e as Error).message);
    } finally {
      setResetting(false);
    }
  }

  return (
    <Screen
      wide
      hero={
        tab === 'requests' && (
          <Hero
            title={!requests ? 'Lesson requests' : pending.length ? `${pending.length} request${pending.length === 1 ? '' : 's'} to review` : 'All caught up'}
            subtitle={
              !requests
                ? undefined
                : pending.length
                  ? 'Approve a time, or deny it with a reason. The family hears either way.'
                  : 'New lesson requests show up here.'
            }
            action={{ label: 'See all lessons', onPress: () => openSection('/manager', 'calendar', '/manager') }}
          />
        )
      }>
      <TabPanel index={MANAGER_SECTIONS.findIndex((s) => s.key === tab)}>
        {tab === 'offers' && <OffersPanel />}
        {tab === 'waitlist' && <WaitlistPanel />}
        {tab === 'programs' && <ManagerPrograms />}
        {tab === 'points' && <ManagerPoints />}
        {tab === 'trades' && <ManagerTrades />}
        {tab === 'billing' && <ManagerBilling />}
        {tab === 'members' && <ClubMembersPanel />}
        {tab === 'deleted' && <DeletedAccountsPanel />}
        {tab === 'feedback' && <AllFeedback />}
        {tab === 'search-coaches' && <InstructorDirectory forManager />}
        {tab === 'search-families' && <FamilyDirectory forManager />}

        {tab === 'requests' && (
          <>
            <NeedsAttention />
            {loading && !requests && <ThemedText themeColor="textSecondary">Loading…</ThemedText>}
            {pending.length > 3 && (
              <SearchBox value={query} onChange={setQuery} placeholder="Search instructors or swimmers" />
            )}
            {!(loading && !requests) && pending.length === 0 && (
              <EmptyState title="Nothing to review." hint="Requests you’ve already answered are under Decided requests." />
            )}
            {pending.length > 0 && groups.length === 0 && (
              <ThemedText type="small" themeColor="textSecondary">
                Nothing matches “{query}”.
              </ThemedText>
            )}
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
                        detail={`${when(r)}\n${extra(r)}`}
                      />
                    ))}
                  </InstructorCard>
                ))}
              </CardGrid>
            )}
          </>
        )}

        {tab === 'decided' && (
          <Section>
            {decided.length > 0 && (
              <SearchBox value={query} onChange={setQuery} placeholder="Search swimmers or instructors" />
            )}
            {requests && decided.length === 0 && (
              <EmptyState title="Nothing decided yet." hint="Requests you approve or deny are listed here." />
            )}
            {decided.length > 0 &&
              found.ahead.length + found.over.length === 0 && (
                <ThemedText type="small" themeColor="textSecondary">
                  Nothing matches “{query}”.
                </ThemedText>
              )}
            {!!found.ahead.length && decidedBoxes('Decided requests', found.ahead)}
            {!!found.over.length && (
              <Section title="Past and cancelled">
                {decidedBoxes('Past and cancelled requests', found.over)}
              </Section>
            )}
          </Section>
        )}

        {tab === 'calendar' && <GoogleCalendarBar />}
        {tab === 'calendar' && (
          <EventCalendar
            events={events}
            loading={eventsLoading}
            pickInstructor
            showPeople={() => true}
            actions={(e) => <ManagerCalendarActions event={e} />}
          />
        )}

        {tab === 'vouchers' && <ManagerVouchers />}

        {tab === 'records' && (
          <Section>
            <RecordsCard />
          </Section>
        )}

        {tab === 'staff' && (
          <Section>
            <View style={styles.searchRow}>
              <View style={{ flex: 1, minWidth: 220 }}>
                <SearchBox value={query} onChange={setQuery} placeholder="Search staff by name or level" />
              </View>
              <View style={styles.addButtons}>
                <Button title="Add an instructor" variant="secondary" onPress={() => router.push('/manager/add-instructor')} />
                <Button title="Add a manager" variant="secondary" onPress={() => router.push('/manager/add-manager')} />
              </View>
            </View>
            <RecordBoxes
              label="Instructors"
              rows={(instructors ?? []).filter((i) => matchesSearch(query, i.name, i.title, ...i.levelsTaught.map((l) => LEVEL_LABEL[l])))}
              rowKey={(i) => i.id}
              rowName={(i) => i.name}
              fields={[
                { title: 'Instructor', cell: (i) => i.name },
                { title: 'Levels', cell: (i) => i.levelsTaught.map((l) => LEVEL_LABEL[l]).join(', ') },
                { title: 'Ages', cell: (i) => `${i.preferredAges.min} to ${i.preferredAges.max}` },
                { title: 'Experience', cell: (i) => `${i.yearsExperience} year${i.yearsExperience === 1 ? '' : 's'}` },
                {
                  title: 'Status',
                  corner: true,
                  cell: (i) =>
                    setupUnfinished(i) ? (
                      <Tag label="Setup not finished" tone="waiting" />
                    ) : (
                      <Tag label={i.active ? 'Active' : 'Inactive'} tone={i.active ? 'done' : 'neutral'} />
                    ),
                },
              ]}
              detail={(i) => <ResetPassword accountId={i.id} name={i.name} />}
            />
          </Section>
        )}
        {tab === 'staff' && <ManagerList />}

        {tab === 'test-data' && (
          <Section>
            <ThemedText type="small" themeColor="textSecondary">
              {BACKEND === 'supabase'
                ? 'Connected to the shared test database. Changes are saved and everyone sees them.'
                : 'Using in-memory sample data. Reloading the app resets it.'}
            </ThemedText>
            {confirmReset ? (
              <>
                <ThemedText type="small">
                  Reset the sample data? Every request, booking, slip and note made since the app opened goes back to the
                  starting sample. Accounts you added keep working.
                </ThemedText>
                <View style={styles.resetRow}>
                  <Button title="Cancel" variant="secondary" disabled={resetting} onPress={() => setConfirmReset(false)} />
                  <Button title={resetting ? 'Resetting…' : 'Yes, reset it'} disabled={resetting} onPress={reset} />
                </View>
              </>
            ) : (
              <View style={styles.narrowButton}>
                <Button
                  title="Reset sample data…"
                  variant="secondary"
                  onPress={() => {
                    setResetDone(false);
                    setConfirmReset(true);
                  }}
                />
              </View>
            )}
            {resetDone && <ThemedText type="small">Sample data reset.</ThemedText>}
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
  // An "any instructor" request has no time until an instructor picks it up, so it can't be approved yet.
  const hasTime = !!request.slotId;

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
            placeholder="The coach is full that week"
            multiline
            maxLength={500}
          />
          <View style={styles.actions}>
            <Button
              title="Back"
              variant="secondary"
              disabled={busy}
              onPress={() => {
                setDenying(false);
                setError(undefined);
              }}
            />
            <Button title={busy ? 'Denying…' : 'Deny request'} disabled={busy} onPress={deny} />
          </View>
        </>
      ) : (
        <>
          <View style={styles.actions}>
            {!hasTime && (
              <ThemedText type="smallBold" style={styles.waiting}>
                Waiting for an instructor
              </ThemedText>
            )}
            <Button title="Deny…" variant="secondary" disabled={busy} onPress={() => setDenying(true)} />
            {hasTime && <Button title="Approve" disabled={busy} onPress={() => run(() => approveRequest(request.id))} />}
          </View>
          {!hasTime && (
            <ThemedText type="small" themeColor="textSecondary">
              An instructor can pick this up, or you can send the family a time under Offers.
            </ThemedText>
          )}
        </>
      )}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { gap: Spacing.one, paddingTop: Spacing.three },
  actions: { flexDirection: 'row', gap: Spacing.two, justifyContent: 'flex-end', marginTop: Spacing.two },
  searchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three, alignItems: 'center' },
  addButtons: { flexDirection: 'row', gap: Spacing.two, marginLeft: 'auto' },
  narrowButton: { alignSelf: 'flex-start', minWidth: 220 },
  resetRow: { flexDirection: 'row', gap: Spacing.two, alignSelf: 'flex-start' },
  waiting: { flex: 1, alignSelf: 'center' },
});
