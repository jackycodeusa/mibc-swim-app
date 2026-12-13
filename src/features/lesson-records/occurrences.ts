import { occurrences } from '@/features/scheduling/series';
import type { Slot } from '@/types/booking';

/**
 * The lesson dates a record can be filled in for. A one-time lesson has one.
 * A weekly lesson has one per week (with moved or skipped weeks applied), up
 * to next week, newest first.
 */
export function lessonDates(slot: Slot, now = new Date()): string[] {
  if (slot.bookingType !== 'recurring') return [slot.start];
  const horizon = new Date(now.getTime() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const all = occurrences(slot).map((o) => o.start);
  const out = all.filter((t) => t.slice(0, 10) <= horizon);
  if (out.length === 0) out.push(all[0] ?? slot.start);
  return out.reverse();
}

/** The lesson that most likely just happened: the latest one that has started. */
export function defaultLessonDate(dates: string[], now = new Date()): string {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
  return dates.find((d) => d <= local) ?? dates[dates.length - 1];
}
