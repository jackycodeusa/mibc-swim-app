/**
 * Weekly series: the individual lesson dates of a recurring slot, and the
 * overlap checks that use them.
 *
 * Every time is Pacific wall-clock time with no time zone ("2027-01-13T16:00:00"
 * means 4 PM in Los Angeles). Weeks are added on the calendar, not in hours, so
 * a 4 PM lesson stays at 4 PM across the daylight-saving change in March.
 *
 * The database does the same checks in public.slot_occurrences() in
 * supabase/schema.sql.
 */
import { pacificNow } from '@/features/calendar/dates';
import type { Recurrence, Slot } from '@/types/booking';

/** A series with no end date is checked this many weeks ahead. */
export const OPEN_ENDED_WEEKS = 26;

/** The longest weekly series: 52 weeks (same cap as create_slot and occurrences_of in schema.sql). */
export const MAX_SERIES_WEEKS = 52;

export interface Occurrence {
  /** When this lesson starts (after any one-date change). */
  start: string;
  /** The date this lesson normally falls on, "2027-01-20". The key for one-date changes. */
  date: string;
  /** True when this one date was moved away from the usual time. */
  moved: boolean;
}

/** Add days to a "YYYY-MM-DD..." wall-clock string, keeping the time of day. */
export function addDaysTo(iso: string, days: number): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10) + iso.slice(10);
}

/** Add minutes to a wall-clock time, with no time zone involved. */
export function addMinutesTo(iso: string, minutes: number): string {
  const [date, time = '00:00:00'] = iso.slice(0, 19).split('T');
  const [y, m, d] = date.split('-').map(Number);
  const [h, min, s = 0] = time.split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, h, min + minutes, s)).toISOString().slice(0, 19);
}

/** Every lesson in a slot. A one-time slot has one; a weekly slot has one per week. */
export function occurrences(slot: Pick<Slot, 'start' | 'bookingType' | 'recurrence'>): Occurrence[] {
  if (slot.bookingType !== 'recurring') return [{ start: slot.start, date: slot.start.slice(0, 10), moved: false }];
  const r: Partial<Recurrence> = slot.recurrence ?? {};
  const last = r.endDate ?? addDaysTo(slot.start, 7 * (OPEN_ENDED_WEEKS - 1)).slice(0, 10);
  const out: Occurrence[] = [];
  let week = 0;
  for (let t = slot.start; t.slice(0, 10) <= last && week < MAX_SERIES_WEEKS; t = addDaysTo(t, 7), week++) {
    const date = t.slice(0, 10);
    const change = r.exceptions?.[date];
    if (change === null) continue; // skipped this week
    out.push(change ? { start: change, date, moved: true } : { start: t, date, moved: false });
  }
  return out;
}

/**
 * The lessons of a slot that start after `since` (Pacific time): the dates a
 * booking made then covers. Matches public.lesson_dates_left() in the database,
 * which the member charges and the card checkout count.
 */
export function lessonsAhead(
  slot: Pick<Slot, 'start' | 'bookingType' | 'recurrence'>,
  since: Date = new Date(),
): Occurrence[] {
  const now = pacificNow(since);
  return occurrences(slot).filter((o) => o.start.slice(0, 19) > now);
}

/**
 * The time to show for a slot: its next lesson. A weekly series that already
 * began would otherwise show its first date, weeks ago. One that's over keeps
 * its usual start.
 */
export function nextStart(slot: Pick<Slot, 'start' | 'bookingType' | 'recurrence'>): string {
  if (slot.bookingType !== 'recurring') return slot.start;
  return lessonsAhead(slot)[0]?.start ?? slot.start;
}

type Timed = Pick<Slot, 'start' | 'lengthMinutes' | 'bookingType' | 'recurrence'>;

function overlapsOnce(aStart: string, aLen: number, bStart: string, bLen: number) {
  return aStart < addMinutesTo(bStart, bLen) && bStart < addMinutesTo(aStart, aLen);
}

/**
 * The first lesson where two slots overlap, or undefined. Checks every date of
 * both series, so one taken date blocks a whole new series.
 */
export function firstClash(a: Timed, b: Timed): Occurrence | undefined {
  const bs = occurrences(b);
  for (const x of occurrences(a)) {
    if (bs.some((y) => overlapsOnce(x.start, a.lengthMinutes, y.start, b.lengthMinutes))) return x;
  }
  return undefined;
}

/** "Wed, Jan 20" */
export function shortDay(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/** The weekday key for a date, e.g. "wed". */
export function weekdayOf(iso: string): Recurrence['weekday'] {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return (['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const)[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** How many people a slot holds. */
export function capacity(slot: Pick<Slot, 'lessonType'>): number {
  return slot.lessonType === 'semi-private' ? 2 : 1;
}
