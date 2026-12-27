import { useState } from 'react';

import { getCalendar, getFamilies, getFamily, getInstructors, getRequests, getSlots, getSwimmers } from '@/data/api';
import type { CalendarPage } from '@/data/api-types';
import { useData } from '@/data/use-data';
import type { Family, Request } from '@/types/booking';

import { addDays, dateKey, fromKey, monthRange, pacificToday, weekDays, type CalendarMode } from './dates';
import { buildEvents, type CalendarEvent, type EventKind } from './events';

const LIVE: Request['status'][] = ['pending', 'approved', 'confirmed'];

/**
 * The lessons that are someone's own, through the data layer only, so it works
 * the same with the sample data or a real backend.
 *
 * - family:     the family's own lessons
 * - instructor: every time this instructor opened, whatever its status
 */
export function useCalendarEvents(role: 'family' | 'instructor', accountId: string) {
  const { data, loading, error } = useData(async () => {
    const [requests, instructors] = await Promise.all([
      getRequests(role === 'family' ? { familyId: accountId } : { instructorId: accountId }),
      getInstructors(),
    ]);
    const live = requests.filter((r) => r.slotId && LIVE.includes(r.status));
    const ids = (of: (r: Request) => string) => [...new Set(live.map(of))];
    const [slots, swimmers, families] = await Promise.all([
      getSlots(role === 'family' ? { ids: ids((r) => r.slotId!) } : { instructorId: accountId }),
      role === 'family' ? getSwimmers({ familyId: accountId }) : getSwimmers({ ids: ids((r) => r.swimmerId) }),
      role === 'family'
        ? getFamily(accountId)
            .catch(() => undefined)
            .then((f) => [f].filter((x): x is Family => !!x))
        : getFamilies({ ids: ids((r) => r.familyId) }),
    ]);
    const events = buildEvents({ slots, requests, instructors, swimmers, families, myFamilyId: role === 'family' ? accountId : undefined });
    return role === 'family' ? events.filter((e) => e.mine) : events;
  }, [role, accountId]);

  /** `loaded` stays false until the first load finishes, so screens can show a placeholder instead of zeros. */
  return { events: data ?? ([] as CalendarEvent[]), loading, loaded: data !== undefined, error };
}

/** Where someone is on the calendar. */
export interface CalendarView {
  mode: CalendarMode;
  /** The day they picked. Unset: the calendar opens on the first day with a lesson. */
  day?: string;
  instructorId?: string;
}

/** What a calendar needs to know about the lessons it hasn't loaded. */
export interface CalendarPaging {
  counts: Record<string, Partial<Record<EventKind, number>>>;
  firstUpcoming?: string;
  coaches: string[];
  kinds?: EventKind[];
  onView: (view: CalendarView) => void;
  /** Load more of the days shown. Unset when they're all here. */
  onMore?: () => void;
}

/** Lessons of each kind a month shows for a day: three names on a computer, four marks on a phone. */
const IN_A_CELL = 4;
const IN_A_LIST = 40;

/**
 * The club's calendar, a page at a time: for a family the open times anyone can
 * request plus their own lessons, for a manager every time from every
 * instructor. A month asks for the first few lessons of each day and how many
 * there are; the day that's picked asks for its whole list.
 */
export function useClubCalendar(role: 'family' | 'manager', accountId: string, initialInstructorId?: string) {
  const [view, setView] = useState<CalendarView>({ mode: 'month', instructorId: initialInstructorId });
  const [each, setEach] = useState(IN_A_LIST);
  const today = pacificToday();
  const { instructorId } = view;
  const family = role === 'family' ? accountId : undefined;

  const { data: instructors } = useData(() => getInstructors());
  const { data: start, error } = useData(() => getCalendar({ from: today, to: today, instructorId, each: 1 }), [today, instructorId, family]);
  const day = view.day ?? (start && (start.firstUpcoming ?? today));
  const [from, to] = day ? rangeOf(view.mode, day) : [];
  const { data: page, loading } = useData(
    () => (from && to ? getCalendar({ from, to, instructorId, each: view.mode === 'month' ? IN_A_CELL : each }) : Promise.resolve(undefined)),
    [from, to, instructorId, view.mode === 'month' ? 0 : each, family],
  );
  // The list under a month: the picked day.
  const listed = view.mode === 'month' ? day : undefined;
  const { data: dayPage } = useData(
    () => (listed ? getCalendar({ from: listed, to: listed, instructorId, each }) : Promise.resolve(undefined)),
    [listed, instructorId, each, family],
  );

  const lessonsOn = (p?: CalendarPage) => {
    if (!p) return [];
    const shown = new Set(p.events);
    return buildEvents({ ...p, instructors, myFamilyId: family }).filter((e) => shown.has(e.id));
  };
  // Of a day that isn't all here yet, only up to where every kind is complete: the rest goes under it, never in between.
  const complete = (p?: CalendarPage) => {
    const lessons = lessonsOn(p);
    const end = new Map<string, string>();
    for (const [d, kinds] of Object.entries(p?.counts ?? {})) {
      for (const [kind, n] of Object.entries(kinds)) {
        if (n <= each) continue;
        const last = lessons.filter((e) => e.kind === kind && e.start.startsWith(d)).reduce((max, e) => (e.start > max ? e.start : max), '');
        if (last < (end.get(d) ?? '~')) end.set(d, last);
      }
    }
    return lessons.filter((e) => e.start <= (end.get(e.start.slice(0, 10)) ?? '~'));
  };
  const monthly = view.mode === 'month';
  const dayEvents = complete(monthly ? dayPage : page);
  const byId = new Map([
    // In a month, the picked day comes from its own list.
    ...(monthly ? lessonsOn(page).filter((e) => !dayPage || !e.start.startsWith(day ?? '')) : []).map((e) => [e.id, e] as const),
    ...dayEvents.map((e) => [e.id, e] as const),
  ]);
  const list = monthly ? dayPage : page;
  const more = !!list && Object.values(list.counts).some((kinds) => Object.values(kinds).some((n) => n > each));

  const paging: CalendarPaging = {
    counts: { ...page?.counts, ...dayPage?.counts },
    firstUpcoming: start?.firstUpcoming,
    coaches: start?.coaches ?? [],
    kinds: start?.kinds,
    onView: (next) => {
      if (next.mode === view.mode && next.day === view.day && next.instructorId === view.instructorId) return;
      setView(next);
      setEach(IN_A_LIST);
    },
    onMore: more ? () => setEach((n) => n * 2) : undefined,
  };
  return { events: [...byId.values()].sort((a, b) => a.start.localeCompare(b.start)), loading: loading || !page, error, paging };
}

/** First and last day a calendar layout shows. */
function rangeOf(mode: CalendarMode, day: string): [string, string] {
  if (mode === 'day') return [day, day];
  if (mode === 'month') return monthRange(fromKey(day));
  const first = weekDays(fromKey(day))[0];
  return [dateKey(first), dateKey(addDays(first, 6))];
}
