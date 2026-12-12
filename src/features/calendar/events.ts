import type { Family, Instructor, Request, Slot, Swimmer, Weekday } from '@/types/booking';

/**
 * What a calendar entry means to the person looking at it. Each kind has its
 * own color and plain-English label, shown in the legend.
 */
export type EventKind = 'open' | 'pending' | 'approved' | 'booked' | 'cancelled';

export const EVENT_KINDS: Record<EventKind, { label: string; color: string; help: string }> = {
  open: { label: 'Open', color: '#282B73', help: 'Anyone eligible can request this time.' },
  pending: { label: 'Waiting for review', color: '#E39B12', help: 'A family asked for this time. A manager reviews it next.' },
  approved: { label: 'Approved', color: '#7A5AF8', help: 'Approved. The family finishes forms and payment next.' },
  booked: { label: 'Booked', color: '#1F9D55', help: 'The lesson is confirmed.' },
  cancelled: { label: 'Cancelled', color: '#8B8D98', help: 'This time was withdrawn.' },
};

/** One lesson time on the calendar, with everything the details panel shows. */
export interface CalendarEvent {
  /** The slot id. */
  id: string;
  start: string;
  lengthMinutes: number;
  kind: EventKind;
  /** Short text for the calendar cell, e.g. "Ellie" or "Open". */
  label: string;
  /** Longer title for the hover card and details, e.g. "Lesson with Ellie Example". */
  title: string;
  slot: Slot;
  instructor?: Instructor;
  /** The live (not denied or cancelled) request for this slot, if any. */
  request?: Request;
  swimmer?: Swimmer;
  family?: Family;
  /** True when this is the signed-in family's own lesson. */
  mine?: boolean;
}

export interface EventSources {
  slots: Slot[];
  requests?: Request[];
  instructors?: Instructor[];
  swimmers?: Swimmer[];
  families?: Family[];
  /** Set for the family view, so their own lessons are labelled "yours". */
  myFamilyId?: string;
}

const LIVE_REQUEST = new Set<Request['status']>(['pending', 'approved', 'confirmed']);

/** "Coach Rowan Tide" -> "Rowan" */
export function shortName(name?: string): string {
  if (!name) return '';
  return name.replace(/^Coach\s+/i, '').split(/\s+/)[0];
}

/** Turn slots and the requests on them into calendar events. */
export function buildEvents({ slots, requests = [], instructors = [], swimmers = [], families = [], myFamilyId }: EventSources) {
  const liveBySlot = new Map<string, Request>();
  for (const r of requests) {
    if (r.slotId && LIVE_REQUEST.has(r.status)) liveBySlot.set(r.slotId, r);
  }

  return slots.map((slot): CalendarEvent => {
    const request = liveBySlot.get(slot.id);
    const instructor = instructors.find((i) => i.id === slot.instructorId);
    const swimmer = request ? swimmers.find((s) => s.id === request.swimmerId) : undefined;
    const family = request ? families.find((f) => f.id === request.familyId) : undefined;
    const kind = kindOf(slot, request);
    const mine = !!myFamilyId && request?.familyId === myFamilyId;
    const coach = shortName(instructor?.name) || 'Coach';
    const who = swimmer?.name;

    let label: string;
    let title: string;
    if (kind === 'open') {
      label = myFamilyId ? coach : 'Open';
      title = `Open lesson with ${instructor?.name ?? 'an instructor'}`;
    } else if (kind === 'cancelled') {
      label = 'Cancelled';
      title = `Cancelled time with ${instructor?.name ?? 'an instructor'}`;
    } else {
      label = who ? shortName(who) : EVENT_KINDS[kind].label;
      title = who ? `${who} with ${instructor?.name ?? 'an instructor'}` : `${EVENT_KINDS[kind].label} lesson`;
    }
    if (mine && myFamilyId) label = `${label} (yours)`;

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
      mine,
    };
  });
}

function kindOf(slot: Slot, request?: Request): EventKind {
  if (slot.status === 'cancelled') return 'cancelled';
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

/** "One-time lesson" or "Every Thursday until Mar 11" */
export function repeatText(slot: Slot): string {
  if (slot.bookingType !== 'recurring') return 'One-time lesson';
  const r = slot.recurrence;
  if (!r) return 'Weekly';
  const until = r.endDate
    ? ` until ${new Date(`${r.endDate}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
    : '';
  return `Every ${WEEKDAY_NAMES[r.weekday]}${until}`;
}

export const LEVEL_LABEL: Record<string, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  'swim-team': 'Swim team',
};

export const PATH_LABEL: Record<Request['path'], string> = {
  'assigned-back-to-back': 'Has an instructor already',
  'waitlist-drop-in': 'Waitlist, one-time opening',
  'waitlist-recurring': 'Waitlist, regular weekly time',
};
