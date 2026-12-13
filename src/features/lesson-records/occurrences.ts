import type { Slot } from '@/types/booking';

import { addMinutes } from '../../../supabase/functions/_shared/records';

/**
 * The lesson dates a record can be filled in for. A one-time lesson has one.
 * A weekly lesson has one per week, up to next week, newest first.
 */
export function lessonDates(slot: Slot, now = new Date()): string[] {
  if (slot.bookingType !== 'recurring') return [slot.start];
  const end = slot.recurrence?.endDate;
  const horizon = new Date(now.getTime() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const out: string[] = [];
  for (let t = slot.start; out.length < 60; t = addMinutes(t, 7 * 24 * 60)) {
    const day = t.slice(0, 10);
    if ((end && day > end) || day > horizon) break;
    out.push(t);
  }
  if (out.length === 0) out.push(slot.start);
  return out.reverse();
}

/** The lesson that most likely just happened: the latest one that has started. */
export function defaultLessonDate(dates: string[], now = new Date()): string {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
  return dates.find((d) => d <= local) ?? dates[dates.length - 1];
}
