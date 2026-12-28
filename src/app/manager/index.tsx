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
import { useGrowing } from '@/components/grow';
import { Hero } from '@/components/hero';
import { RecordBoxes } from '@/components/record-boxes';
import { matchesSearch, SearchBox } from '@/components/controls';
import { TabPanel } from '@/components/motion';
import { useSection } from '@/components/sidebar';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Type } from '@/constants/theme';
import {
  approveRequest,
  BACKEND,
  denyRequest,
  getDecidedRequests,
  getInstructors,
  getRequests,
  resetSampleData,
} from '@/data/api';
import { useSlotLookup, useSwimmerLookup } from '@/data/lookup';
import { useData } from '@/data/use-data';
import { useSettled } from '@/data/use-settled';
import { EventCalendar } from '@/features/calendar/event-calendar';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { LessonStrip } from '@/features/calendar/lesson-strip';
import { lessonHeadline, timeUntil } from '@/features/calendar/next-lesson';
import { GoogleCalendarBar } from '@/features/google/calendar-bar';
import { useClubCalendar } from '@/features/calendar/use-calendar-events';
import { ManagerCalendarActions } from '@/features/manager/calendar-actions';
import { ErrorText, Field } from '@/features/manager/field';
import { useClubNextLessons } from '@/features/manager/club-next-lessons';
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
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme';
import { nextStart } from '@/features/scheduling/series';
import type { Request } from '@/types/booking';

/**
 * Manager home. The sidebar keeps one job on screen at a time: the request
 * queue (approve, or deny with a reason), decided requests, offers, every
 * lesson on a calendar, coach vouchers, records, staff and test data.
 */
export default function ManagerHome() {
  const { data: instructors } = useData(() => getInstructors());
  const tab = useSection<ManagerSection>('requests', MANAGER_SECTIONS);
  const [resetting, setResetting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [resetError, setResetError] = useState<string>();

  // Each page keeps its own search, so a search typed on one page never hides things on another.
  const [queries, setQueries] = useState<Partial<Record<ManagerSection, string>>>({});
  const query = queries[tab] ?? '';
  const setQuery = (q: string) => setQueries((all) => ({ ...all, [tab]: q }));

  const requests = useWaiting(tab === 'requests');
  const pending = requests?.length ?? 0;
  const now = useNow();
  const toReview = `${pending} request${pending === 1 ? '' : 's'} to review`;
  const { lessons, loaded } = useClubNextLessons(tab === 'requests', now);
  const nextLesson = lessons[0];

  const seeAllLessons = () => openSection('/manager', 'calendar', '/manager');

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
            {...(nextLesson
              ? {
                  ...lessonHeadline(nextLesson, now),
                  subtitle: [nextLesson.title, timeUntil(nextLesson.start, now)].filter(Boolean).join(', '),
                }
              : { title: !requests || !loaded ? 'Lesson requests' : pending ? toReview : 'All caught up' })}
            action={{ label: 'See all lessons', onPress: seeAllLessons }}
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
            {!!nextLesson && pending > 0 && (
              <ThemedText role="heading" aria-level={2} style={Type.h2}>
                {toReview}
              </ThemedText>
            )}
            <WaitingRequests requests={requests} query={query} setQuery={setQuery} />
            <LessonStrip events={lessons} next={nextLesson} now={now} who="both" onPress={seeAllLessons} />
          </>
        )}

        {tab === 'decided' && <DecidedRequests query={query} setQuery={setQuery} />}

        {tab === 'calendar' && <GoogleCalendarBar />}
        {tab === 'calendar' && <ClubCalendar />}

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

/** Requests waiting for a manager, loaded while their page is open. */
function useWaiting(open: boolean) {
  return useData(() => (open ? getRequests({ status: 'pending' }) : Promise.resolve(undefined)), [open]).data;
}

const ANY = 'Any instructor';

/** How long, what kind, who picked it up, and what times suit the family. */
function aboutRequest(r: Request, coach: (id?: string) => string) {
  return [
    `${r.lengthMinutes} min ${r.lessonType === 'semi-private' ? 'semi-private' : 'private'}, ${r.bookingType === 'recurring' ? 'every week' : 'one time'}`,
    r.pickedUpAt && `Picked up by ${coach(r.instructorId)}`,
    !r.slotId && r.preferredTimes && `Works for them: ${r.preferredTimes}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function useCoachName() {
  const { data: instructors } = useData(() => getInstructors());
  const names = new Map(instructors?.map((i) => [i.id, i.name]));
  return { instructors, coach: (id?: string) => names.get(id ?? '') ?? ANY };
}

interface SearchProps {
  query: string;
  setQuery: (query: string) => void;
}

/**
 * One card per instructor with their waiting requests, busiest first, then
 * a card for requests any eligible instructor can take (if there are any).
 */
function WaitingRequests({ requests, query, setQuery }: SearchProps & { requests?: Request[] }) {
  const { instructors, coach } = useCoachName();
  const swimmerOf = useSwimmerLookup();
  const pending = requests ?? [];
  // The search box only shows with more than 3 requests; with fewer, nothing is filtered.
  const searching = pending.length > 3 && !!query.trim();
  const waiting = new Map<string | undefined, Request[]>();
  for (const r of pending) {
    const list = waiting.get(r.instructorId);
    if (list) list.push(r);
    else waiting.set(r.instructorId, [r]);
  }
  // Only cards with something to decide; the Instructors page lists everyone.
  const groups = [...(instructors ?? []), undefined]
    .map((instructor) => ({ instructor, items: waiting.get(instructor?.id) ?? [] }))
    .filter((g) => g.items.length)
    .filter((g) => !searching || matchesSearch(query, g.instructor?.name ?? ANY, ...g.items.map((r) => swimmerOf(r.swimmerId)?.name ?? ANY)))
    .sort((a, b) => b.items.length - a.items.length);

  if (!requests) return <ThemedText themeColor="textSecondary">Loading…</ThemedText>;
  return (
    <>
      {pending.length > 3 && <SearchBox value={query} onChange={setQuery} placeholder="Search instructors or swimmers" />}
      {pending.length === 0 && (
        <EmptyState title="Nothing to review." hint="Requests you’ve already answered are under Decided requests." />
      )}
      {pending.length > 0 && !!instructors && groups.length === 0 && (
        <ThemedText type="small" themeColor="textSecondary">
          Nothing matches “{query}”.
        </ThemedText>
      )}
      <CardGrid>
        {groups.map(({ instructor, items }) => (
          <InstructorCard key={instructor?.id ?? 'any'} instructor={instructor} waiting={items.length}>
            <PendingRows items={items} coach={coach} />
          </InstructorCard>
        ))}
      </CardGrid>
    </>
  );
}

function PendingRows({ items, coach }: { items: Request[]; coach: (id?: string) => string }) {
  const { count, attach, onLayout } = useGrowing(items.length);
  const swimmerOf = useSwimmerLookup();
  const slotOf = useSlotLookup();
  const when = (r: Request) => {
    const slot = slotOf(r.slotId);
    return slot ? formatWhen(nextStart(slot)) : 'No set time';
  };
  return (
    <View ref={attach} onLayout={onLayout} style={styles.items}>
      {items.slice(0, count).map((r, i) => (
        <PendingRow
          key={r.id}
          first={i === 0}
          request={r}
          title={swimmerOf(r.swimmerId)?.name ?? ANY}
          detail={`${when(r)}\n${aboutRequest(r, coach)}`}
        />
      ))}
    </View>
  );
}

const PAGE = 60;

/** Requests already answered: what's ahead, then what's past or cancelled, a page at a time. */
function DecidedRequests({ query, setQuery }: SearchProps) {
  const { coach } = useCoachName();
  const search = useSettled(query);
  const [limit, setLimit] = useState({ search, ahead: PAGE, over: PAGE });
  const { ahead, over } = limit.search === search ? limit : { ahead: PAGE, over: PAGE };
  const { data: page } = useData(() => getDecidedRequests({ query: search, ahead, over }), [search, ahead, over]);
  const swimmers = new Map(page?.swimmers.map((s) => [s.id, s.name]));
  const name = (t: TimedRequest) => swimmers.get(t.request.swimmerId) ?? ANY;
  const found = splitRequests(page?.requests ?? [], page?.slots, pacificNow());
  const boxes = (label: string, rows: TimedRequest[], onMore?: () => void) => (
    <RecordBoxes
      label={label}
      rows={rows}
      onMore={onMore}
      rowKey={(t) => t.request.id}
      rowName={name}
      fields={[
        { title: 'Swimmer', cell: name },
        { title: 'Instructor', cell: (t) => coach(t.request.instructorId) },
        { title: 'When', cell: (t) => (t.when ? formatWhen(t.when) : 'No set time') },
        { title: 'Lesson', cell: (t) => aboutRequest(t.request, coach) },
        { title: 'Reason', cell: (t) => t.request.denialReason ?? '' },
        { title: 'Status', corner: true, cell: (t) => <StatusPill status={t.status} /> },
      ]}
    />
  );
  return (
    <Section>
      {page?.any && <SearchBox value={query} onChange={setQuery} placeholder="Search swimmers or instructors" />}
      {page && !page.any && <EmptyState title="Nothing decided yet." hint="Requests you approve or deny are listed here." />}
      {page?.any && found.ahead.length + found.over.length === 0 && (
        <ThemedText type="small" themeColor="textSecondary">
          Nothing matches “{query}”.
        </ThemedText>
      )}
      {!!found.ahead.length &&
        boxes(
          'Decided requests',
          found.ahead,
          page && page.aheadTotal > ahead ? () => setLimit({ search, ahead: ahead * 2, over }) : undefined,
        )}
      {!!found.over.length && (
        <Section title="Past and cancelled">
          {boxes(
            'Past and cancelled requests',
            found.over,
            page && page.overTotal > over ? () => setLimit({ search, ahead, over: over * 2 }) : undefined,
          )}
        </Section>
      )}
    </Section>
  );
}

/** Every lesson time from every instructor. */
function ClubCalendar() {
  const { events, loading, paging } = useClubCalendar('manager', '');
  return (
    <EventCalendar
      events={events}
      loading={loading}
      paging={paging}
      pickInstructor
      showPeople={() => true}
      actions={(e) => <ManagerCalendarActions event={e} />}
    />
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
  items: { gap: Spacing.two },
  actions: { flexDirection: 'row', gap: Spacing.two, justifyContent: 'flex-end', marginTop: Spacing.two },
  searchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three, alignItems: 'center' },
  addButtons: { flexDirection: 'row', gap: Spacing.two, marginLeft: 'auto' },
  narrowButton: { alignSelf: 'flex-start', minWidth: 220 },
  resetRow: { flexDirection: 'row', gap: Spacing.two, alignSelf: 'flex-start' },
  waiting: { flex: 1, alignSelf: 'center' },
});
