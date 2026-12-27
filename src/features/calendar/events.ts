import { StatusColors, type ColorScheme, type StatusColor } from '@/constants/theme';
import { useScheme } from '@/features/settings/appearance';
import { addMinutesTo, capacity, occurrences, type Occurrence } from '@/features/scheduling/series';
import type { Family, Instructor, Request, Slot, Swimmer, Weekday } from '@/types/booking';

/**
 * What a calendar entry means to the person looking at it. Each kind has its
 * own status colours and plain-English label, shown in the legend.
 */
export type EventKind = 'open' | 'pending' | 'approved' | 'booked' | 'cancelled' | 'trade';

export const EVENT_KINDS: Record<EventKind, { label: string; help: string }> = {
  open: { label: 'Open', help: 'Families can request this time.' },
  pending: { label: 'Waiting for review', help: 'A family asked for this time. A manager reviews it next.' },
  approved: { label: 'Approved', help: 'Approved. The family finishes forms and payment next.' },
  booked: { label: 'Booked', help: 'The lesson is confirmed.' },
  cancelled: { label: 'Cancelled', help: 'This time was withdrawn.' },
  trade: {
    label: 'Up for grabs',
    help: 'Another instructor can’t teach this lesson. Take it, and a manager approves the trade.',
  },
};

const kindColors = (scheme: ColorScheme): Record<EventKind, StatusColor> => {
  const c = StatusColors[scheme];
  return {
    open: c.open,
    pending: c.pending,
    approved: c.approved,
    booked: c.confirmed,
    cancelled: c.cancelled,
    // Grey, so it reads apart from the navy steps beside it on the trading board.
    trade: { ...c.neutral, bar: c.neutral.text },
  };
};
const KIND_COLORS = { light: kindColors('light'), dark: kindColors('dark') };

/** Each kind's badge `text` on `fill`, and its stronger `bar` for a thin edge or a dot, never for text. */
export const useKindColors = () => KIND_COLORS[useScheme()];

/** The same line for the family whose lesson it is (or the instructor who posted a trade). */
const MY_HELP: Partial<Record<EventKind, string>> = {
  pending: 'You asked for this time. A manager will review it soon.',
  approved: 'Approved. Book it to finish.',
  booked: 'You’re booked. See you at the pool.',
  // The instructor's own lesson on the trading board.
  trade: 'You put this lesson up for trade. Another instructor can take it, and a manager approves the trade.',
};

/** Has this time ended? A lesson that's still going isn't over. */
export const isOver = (e: Pick<CalendarEvent, 'start' | 'lengthMinutes'>, now: string) => addMinutesTo(e.start, e.lengthMinutes) <= now.padEnd(19, ':00');

/** Has a booked lesson ended? Then it reads "Done" instead of "Booked". */
export const isDone = (e: CalendarEvent, now: string) => e.kind === 'booked' && isOver(e, now);

/** One line on what a lesson's status means to the person looking at it. */
export function kindHelp(e: CalendarEvent, now: string) {
  if (isDone(e, now)) return 'This lesson has happened.';
  return (e.mine && MY_HELP[e.kind]) || EVENT_KINDS[e.kind].help;
}

/** "2 lessons, 1 open time": open times aren't lessons yet, so they're counted apart. */
export function daySummary(events: CalendarEvent[]) {
  return summaryOf((kind) => events.filter((e) => e.kind === kind).length);
}

/** The same, from how many there are of each kind. */
export function summaryOf(howMany: (kind: EventKind) => number) {
  const count = (kinds: EventKind[]) => kinds.reduce((sum, k) => sum + howMany(k), 0);
  const say = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : '');
  return (
    [
      say(count(['booked', 'approved', 'pending']), 'lesson', 'lessons'),
      say(count(['open']), 'open time', 'open times'),
      say(count(['trade']), 'up for grabs', 'up for grabs'),
      say(count(['cancelled']), 'cancelled', 'cancelled'),
    ]
      .filter(Boolean)
      .join(', ') || 'No lessons'
  );
}

/** One lesson time on the calendar, with everything the details panel shows. */
export interface CalendarEvent {
  /** The slot id, plus "@date" for one week of a weekly series. */
  id: string;
  start: string;
  lengthMinutes: number;
  kind: EventKind;
  /** Short text for the calendar cell, e.g. "Ellie" or "Open". */
  label: string;
  /** Longer title for the hover card and details, e.g. "Ellie Morgan with Coach Rowan Tide". */
  title: string;
  slot: Slot;
  instructor?: Instructor;
  /** The live (not denied or cancelled) request for this slot, if any. The family's own one first. */
  request?: Request;
  swimmer?: Swimmer;
  family?: Family;
  /** Every live request on the slot (two for a full semi-private lesson). */
  requests: Request[];
  /**
   * Everyone booked into the lesson, one entry per live request. `theirs` marks
   * another family's swimmer in the family view (shown only as "another family").
   */
  people: { request: Request; swimmer?: Swimmer; family?: Family; theirs: boolean }[];
  /** Places still free (a semi-private lesson holds two). */
  spotsLeft: number;
  /** Which week of a weekly series this is. */
  occurrence: Occurrence;
  /** True when this is the signed-in family's own lesson. */
  mine?: boolean;
}

export interface EventSources {
  slots: Slot[];
  requests?: Request[];
  instructors?: Instructor[];
  swimmers?: Swimmer[];
  families?: Family[];
  /** Set for the family view, so their own lessons are marked `mine`. */
  myFamilyId?: string;
}

const LIVE_REQUEST = new Set<Request['status']>(['pending', 'approved', 'confirmed']);

/** "Coach Rowan Tide" -> "Rowan" */
export function shortName(name?: string): string {
  if (!name) return '';
  return name.replace(/^Coach\s+/i, '').split(/\s+/)[0];
}

/**
 * Turn slots and the requests on them into calendar events. A weekly series
 * becomes one event per week (with one-date changes applied), so each date
 * shows on the calendar.
 */
export function buildEvents({ slots, requests = [], instructors = [], swimmers = [], families = [], myFamilyId }: EventSources) {
  const liveBySlot = new Map<string, Request[]>();
  for (const r of requests) {
    if (r.slotId && LIVE_REQUEST.has(r.status)) liveBySlot.set(r.slotId, [...(liveBySlot.get(r.slotId) ?? []), r]);
  }
  const instructorOf = new Map(instructors.map((i) => [i.id, i]));
  const swimmerOf = new Map(swimmers.map((s) => [s.id, s]));
  const familyOf = new Map(families.map((f) => [f.id, f]));

  return slots.flatMap((slot) => {
    const live = (liveBySlot.get(slot.id) ?? []).sort(
      (a, b) => Number(b.familyId === myFamilyId) - Number(a.familyId === myFamilyId),
    );
    const base = eventFor(slot, live);
    if (slot.bookingType !== 'recurring') return [base];
    return occurrences(slot).map((occurrence) => ({
      ...base,
      id: `${slot.id}@${occurrence.date}`,
      start: occurrence.start,
      occurrence,
    }));
  });

  function eventFor(slot: Slot, live: Request[]): CalendarEvent {
    const request = live[0];
    const instructor = instructorOf.get(slot.instructorId);
    const swimmer = request ? swimmerOf.get(request.swimmerId) : undefined;
    const family = request ? familyOf.get(request.familyId) : undefined;
    const people = live.map((r) => ({
      request: r,
      swimmer: swimmerOf.get(r.swimmerId),
      family: familyOf.get(r.familyId),
      theirs: !!myFamilyId && r.familyId !== myFamilyId,
    }));
    // A family sees only its own requests; placesTaken counts everyone's.
    const spotsLeft = Math.max(0, capacity(slot) - Math.max(live.length, slot.placesTaken ?? 0));
    const kind = kindOf(slot, request, myFamilyId);
    const mine = !!myFamilyId && request?.familyId === myFamilyId;
    const coach = shortName(instructor?.name) || 'Coach';
    // Everyone this viewer may see by name (a family sees only their own swimmers).
    const names = people.filter((p) => !p.theirs && p.swimmer).map((p) => p.swimmer!.name);
    const who = names.length ? names.join(' and ') : undefined;

    let label: string;
    let title: string;
    if (kind === 'open') {
      label = myFamilyId ? coach : live.length ? `${shortName(swimmer?.name)} +${spotsLeft} spot` : 'Open';
      title = `${capacity(slot) > 1 ? 'Semi-private' : 'Open'} lesson with ${instructor?.name ?? 'an instructor'}${
        live.length ? ` (${spotsLeft} ${spotsLeft === 1 ? 'place' : 'places'} left)` : ''
      }`;
    } else if (kind === 'cancelled') {
      label = 'Cancelled';
      title = `Cancelled time with ${instructor?.name ?? 'an instructor'}`;
    } else {
      label = names.length ? names.map((n) => shortName(n)).join(' & ') : EVENT_KINDS[kind].label;
      title = who ? `${who} with ${instructor?.name ?? 'an instructor'}` : `${EVENT_KINDS[kind].label} lesson`;
    }

    return {
      id: slot.id,
      start: slot.start,
      lengthMinutes: slot.lengthMinutes,
      kind,
      label,
      title,
      slot,
      instructor,
      request,
      swimmer,
      family,
      requests: live,
      people,
      spotsLeft,
      occurrence: { start: slot.start, date: slot.start.slice(0, 10), moved: false },
      mine,
    };
  }
}

function kindOf(slot: Slot, request?: Request, myFamilyId?: string): EventKind {
  if (slot.status === 'cancelled') return 'cancelled';
  // A semi-private lesson with a place left is open to other families, but
  // shows its own state to the family (or staff) already in it.
  if (slot.status === 'open' && request && myFamilyId && request.familyId !== myFamilyId) return 'open';
  if (request?.status === 'confirmed' || slot.status === 'confirmed') return 'booked';
  if (request?.status === 'approved') return 'approved';
  if (request?.status === 'pending' || slot.status === 'pending') return 'pending';
  return 'open';
}

const WEEKDAY_NAMES: Record<Weekday, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

/** "One-time lesson" or "Every Thursday until Mar 11 (9 lessons)" */
export function repeatText(slot: Slot): string {
  if (slot.bookingType !== 'recurring') return 'One-time lesson';
  const r = slot.recurrence;
  if (!r) return 'Weekly';
  const until = r.endDate
    ? ` until ${new Date(`${r.endDate}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
    : '';
  const changes = Object.keys(r.exceptions ?? {}).length;
  return `Every ${WEEKDAY_NAMES[r.weekday]}${until} (${occurrences(slot).length} lessons${
    changes ? `, ${changes} date${changes === 1 ? '' : 's'} changed` : ''
  })`;
}

export const LEVEL_LABEL: Record<string, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  'swim-team': 'Swim team',
};

export const PATH_LABEL: Record<Request['path'], string> = {
  'assigned-back-to-back': 'Returning student, kept their regular time',
  'waitlist-drop-in': 'From the waitlist, one-time opening',
  'waitlist-recurring': 'From the waitlist, weekly time',
};
