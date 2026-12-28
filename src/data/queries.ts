/**
 * The one-page reads (searches, counts, the calendar), worked out from whole
 * lists. The in-memory backend uses them, and so does the Supabase backend
 * when supabase/scale-100k.sql hasn't been run yet. That file does the same
 * work inside the database, so a club with 100,000 families never sends them
 * all to one phone. Change a rule here, change it there too.
 */
import { slotFits, slotsOn } from '@/features/availability/availability';
import { pacificNow, pacificToday } from '@/features/calendar/dates';
import { buildEvents } from '@/features/calendar/events';
import { familyName } from '@/features/directory/names';
import { matchLevel } from '@/features/scheduling/matching';
import { splitRequests } from '@/features/scheduling/request-timing';
import { lessonsAhead, occurrences } from '@/features/scheduling/series';
import { familySetupUnfinished } from '@/features/setup/checks';
import type {
  ClubMember,
  Family,
  Instructor,
  MemberCharge,
  Note,
  ProgramSignup,
  Request,
  ShiftTrade,
  Slot,
  Swimmer,
  SwimLevel,
  Voucher,
  Weekday,
} from '@/types/booking';

import type {
  CalendarPage,
  CalendarSearch,
  ClubMemberPage,
  DecidedPage,
  DecidedSearch,
  DeletedAccount,
  FamiliesFree,
  FamilyPage,
  FamilySearch,
  ManagerCounts,
  RequestFilter,
  SlotFilter,
} from './api-types';

const LIVE = new Set<Request['status']>(['pending', 'approved', 'confirmed']);
const WEEKDAYS: Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** Does every word typed appear somewhere? (The same as matchesSearch() on the screens.) */
function matches(query: string, ...fields: (string | undefined)[]) {
  const text = fields.filter(Boolean).join(' ').toLowerCase();
  return query.toLowerCase().split(/\s+/).every((w) => text.includes(w));
}

function groupBy<T>(items: T[], key: (item: T) => string | undefined): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    if (k === undefined) continue;
    const list = out.get(k);
    if (list) list.push(item);
    else out.set(k, [item]);
  }
  return out;
}

/** Does a slot belong in a list asked for with this filter? */
export function slotInList(f: SlotFilter, slot: Slot) {
  return (
    (!f.instructorId || slot.instructorId === f.instructorId) &&
    (!f.status || slot.status === f.status) &&
    (!f.ids || f.ids.includes(slot.id)) &&
    (!f.ahead || lessonsAhead(slot).length > 0) &&
    (!f.day || occurrences(slot).some((o) => o.start.startsWith(f.day!)))
  );
}

/** Does a request belong in a list asked for with this filter? */
export function requestInList(f: RequestFilter, r: Request) {
  return (
    (!f.familyId || r.familyId === f.familyId) &&
    (!f.instructorId || r.instructorId === f.instructorId) &&
    (!f.status || r.status === f.status) &&
    (!f.openToAny || (r.status === 'pending' && !r.slotId && !r.instructorId)) &&
    (!f.slotIds || (!!r.slotId && f.slotIds.includes(r.slotId))) &&
    (!f.swimmerIds || f.swimmerIds.includes(r.swimmerId))
  );
}

export function managerCounts(lists: {
  requests: Request[];
  vouchers: Voucher[];
  trades: ShiftTrade[];
  charges: MemberCharge[];
  notes: Note[];
  signups: ProgramSignup[];
  families: Family[];
  deleted: DeletedAccount[];
}): ManagerCounts {
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  return {
    pending: lists.requests.filter((r) => r.status === 'pending').length,
    turnedIn: lists.vouchers.filter((v) => v.status === 'turned-in').length,
    claimedTrades: lists.trades.filter((t) => t.status === 'claimed').length,
    toBill: new Set(lists.charges.filter((c) => c.status === 'pending').map((c) => c.memberId)).size,
    newNotes: lists.notes.filter((n) => (n.kind === 'feedback' || n.kind === 'family-note') && n.createdAt > weekAgo).length,
    programsToApprove: lists.signups.filter((s) => s.status === 'pending').length,
    // New sign-ups waiting for a manager to confirm the membership (not removed families).
    familiesToConfirm: lists.families.filter((f) => !f.membershipConfirmed && !f.memberId.startsWith('deleted-')).length,
    restorable: lists.deleted.filter((d) => !d.restoredAt && !d.problem).length,
  };
}

export function familySearch(families: Family[], swimmers: Swimmer[], search: FamilySearch, forManager: boolean): FamilyPage {
  const kids = groupBy(swimmers, (s) => s.familyId);
  const found = families
    .filter((f) => forManager || !familySetupUnfinished(f))
    // Deleted or removed families stay in the records without names; they're listed under Deleted accounts.
    .filter((f) => !f.memberId.startsWith('deleted-'))
    .filter((f) => !search.day || !!f.preferredTimes?.some((w) => w.weekday === search.day))
    .filter((f) => matches(search.query, f.guardianName, f.memberId, familyName(f), f.email, ...(kids.get(f.id) ?? []).map((s) => s.name)))
    // Managers: new sign-ups waiting for a confirmed membership come first.
    .sort(
      (a, b) =>
        (forManager ? Number(a.membershipConfirmed) - Number(b.membershipConfirmed) : 0) || familyName(a).localeCompare(familyName(b)),
    );
  const page = found.slice(0, search.limit);
  return { total: found.length, families: page, swimmers: page.flatMap((f) => kids.get(f.id) ?? []) };
}

export function familiesFree(families: Family[], swimmers: Swimmer[], me: Instructor | undefined, day: Weekday, limit: number): FamiliesFree {
  const kids = groupBy(swimmers, (s) => s.familyId);
  const able = families.filter((f) => kids.has(f.id) && !f.memberId.startsWith('deleted-'));
  const freeOn = (d: Weekday) => able.filter((f) => slotsOn(d, f.preferredTimes).length > 0);
  const fits = (f: Family) => slotsOn(day, f.preferredTimes).filter((t) => slotFits(day, t, me?.availability)).length;
  const page = freeOn(day)
    .map((f) => ({ f, n: fits(f) }))
    .sort((a, b) => b.n - a.n)
    .slice(0, limit)
    .map((x) => x.f);
  return {
    counts: Object.fromEntries(WEEKDAYS.map((d) => [d, freeOn(d).length])),
    families: page,
    swimmers: page.flatMap((f) => kids.get(f.id) ?? []),
  };
}

export function decidedRequests(
  lists: { requests: Request[]; slots: Slot[]; swimmers: Swimmer[]; instructors: Instructor[] },
  search: DecidedSearch,
): DecidedPage {
  const decided = lists.requests.filter((r) => r.status !== 'pending');
  const swimmer = new Map(lists.swimmers.map((s) => [s.id, s]));
  const coach = new Map(lists.instructors.map((i) => [i.id, i.name]));
  const { ahead, over } = splitRequests(
    decided.filter((r) =>
      matches(search.query, swimmer.get(r.swimmerId)?.name ?? 'Any instructor', coach.get(r.instructorId ?? '') ?? 'Any instructor'),
    ),
    lists.slots,
    pacificNow(),
  );
  const page = [...ahead.slice(0, search.ahead), ...over.slice(0, search.over)];
  return {
    any: decided.length > 0,
    aheadTotal: ahead.length,
    overTotal: over.length,
    requests: page.map((t) => t.request),
    slots: page.flatMap((t) => (t.slot ? [t.slot] : [])),
    swimmers: page.flatMap((t) => swimmer.get(t.request.swimmerId) ?? []),
  };
}

export function clubMemberSearch(members: ClubMember[], search: { query: string; limit: number }): ClubMemberPage {
  const found = members.filter((m) => matches(search.query, m.memberId, m.lastName, m.firstName, m.email, m.membershipType));
  return {
    total: members.length,
    active: members.filter((m) => m.status === 'active').length,
    registered: members.filter((m) => m.registered).length,
    matching: found.length,
    members: found.slice(0, search.limit),
  };
}

/** The levels of the swimmers booked into a slot (the level matching uses). */
export function levelsOnSlot(slotId: string, requests: Request[], swimmers: Swimmer[]): SwimLevel[] {
  const ids = new Set(requests.filter((r) => r.slotId === slotId && LIVE.has(r.status)).map((r) => r.swimmerId));
  return swimmers.filter((s) => ids.has(s.id)).map(matchLevel);
}

/** A family's own live requests, by time. */
const slotsOf = (requests: Request[], familyId: string) =>
  new Set(requests.filter((r) => r.familyId === familyId && r.slotId && LIVE.has(r.status)).map((r) => r.slotId));

export function openTimes(slots: Slot[], requests: Request[], myFamilyId?: string): Record<string, number> {
  const mine = myFamilyId ? slotsOf(requests, myFamilyId) : new Set();
  const out: Record<string, number> = {};
  for (const s of slots) {
    if (s.status !== 'open' || mine.has(s.id) || !lessonsAhead(s).length) continue;
    out[s.instructorId] = (out[s.instructorId] ?? 0) + 1;
  }
  return out;
}

export function calendarPage(
  lists: { slots: Slot[]; requests: Request[]; families: Family[]; swimmers: Swimmer[]; instructors: Instructor[] },
  search: CalendarSearch,
  myFamilyId?: string,
): CalendarPage {
  const now = pacificNow();
  const all = buildEvents({ ...lists, requests: myFamilyId ? lists.requests.filter((r) => r.familyId === myFamilyId) : lists.requests, myFamilyId })
    // Families see open times still ahead (a time that has passed can't be booked) and their own lessons.
    .filter((e) => !myFamilyId || (e.kind === 'open' && e.start > now) || e.mine)
    .sort((a, b) => a.start.localeCompare(b.start));
  const events = search.instructorId ? all.filter((e) => e.slot.instructorId === search.instructorId) : all;
  const counts: CalendarPage['counts'] = {};
  const shown: typeof events = [];
  for (const e of events) {
    const day = e.start.slice(0, 10);
    if (day < search.from || day > search.to || e.kind === 'trade') continue;
    const kinds = (counts[day] ??= {});
    const n = (kinds[e.kind] = (kinds[e.kind] ?? 0) + 1);
    if (n <= search.each) shown.push(e);
  }
  // Everything in the order it came in: lessons at the same time keep it.
  const only = <T extends { id: string }>(all: T[], used: (T | undefined)[]) => {
    const ids = new Set(used.map((x) => x?.id));
    return all.filter((x) => ids.has(x.id));
  };
  const today = pacificToday();
  return {
    events: shown.map((e) => e.id),
    counts,
    firstUpcoming: events.find((e) => e.start.slice(0, 10) >= today)?.start.slice(0, 10),
    coaches: [...new Set(all.map((e) => e.slot.instructorId))],
    kinds: myFamilyId ? undefined : [...new Set(events.map((e) => e.kind).filter((k) => k !== 'trade'))],
    slots: only(lists.slots, shown.map((e) => e.slot)),
    requests: only(lists.requests, shown.flatMap((e) => e.requests)),
    families: only(lists.families, shown.flatMap((e) => e.people.map((p) => p.family))),
    swimmers: only(lists.swimmers, shown.flatMap((e) => e.people.map((p) => p.swimmer))),
  };
}
