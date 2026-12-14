import { pacificNow } from '@/features/calendar/dates';
import { occurrences } from '@/features/scheduling/series';
import type { Slot } from '@/types/booking';

/** The time now at the pool (Pacific wall clock), whatever the phone's time zone. */
export { pacificNow };

/** Today's date at the pool (Pacific time), "2027-01-20". */
export const pacificToday = (now = new Date()) => pacificNow(now).slice(0, 10);

/**
 * The lesson dates a record can be filled in for. A one-time lesson has one.
 * A weekly lesson has one per week (with moved or skipped weeks applied), up
 * to today (Pacific time: the database refuses records for later dates),
 * newest first.
 */
export function lessonDates(slot: Slot, now = new Date()): string[] {
  if (slot.bookingType !== 'recurring') return [slot.start];
  const horizon = pacificToday(now);
  const all = occurrences(slot).map((o) => o.start);
  const out = all.filter((t) => t.slice(0, 10) <= horizon);
  if (out.length === 0) out.push(all[0] ?? slot.start);
  return out.reverse();
}

/** The lesson that most likely just happened: the latest one that has started. */
export function defaultLessonDate(dates: string[], now = new Date()): string {
  const local = pacificNow(now);
  return dates.find((d) => d <= local) ?? dates[dates.length - 1];
}
