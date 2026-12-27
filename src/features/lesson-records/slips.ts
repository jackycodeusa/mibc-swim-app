import { pacificNow } from '@/features/calendar/dates';
import { lessonDates } from '@/features/lesson-records/occurrences';
import type { LessonRecord, Request, Slot } from '@/types/booking';

/**
 * The instructor's slip system, in three piles:
 * - to write: paid lessons that have happened and have no slip yet,
 * - saved: slips filled in but not yet signed by both sides,
 * - submitted: slips signed by both sides (ready to turn in, or turned in).
 */

export interface SlipToWrite {
  slotId: string;
  date: string;
  /** Everyone booked into the lesson (two for a semi-private lesson). */
  requests: Request[];
}

/**
 * When a booking started covering lessons: a member-account booking is charged
 * for the dates after it was paid; any other booking covers the dates after the
 * request was made. Weeks of a series before that were never booked, so they
 * get no slip (the database refuses them too).
 */
export function bookedSince(r: Pick<Request, 'paymentMethod' | 'paidAt' | 'createdAt'>): string {
  const from = r.paymentMethod === 'member-account' && r.paidAt ? r.paidAt : r.createdAt;
  return pacificNow(new Date(from));
}

/** Does this booking cover that date? A cancelled one covers only the weeks taught before it was cancelled. */
export function bookingCovers(r: Pick<Request, 'paymentMethod' | 'paidAt' | 'createdAt' | 'cancelledAt'>, date: string): boolean {
  const at = date.slice(0, 19);
  return at >= bookedSince(r) && (!r.cancelledAt || at < pacificNow(new Date(r.cancelledAt)));
}

/** Paid lessons with no slip yet: ones that already happened (due), and ones coming up. */
export function slipsToWrite(
  requests: Request[],
  slots: Slot[],
  records: LessonRecord[],
  now = new Date(),
): { due: SlipToWrite[]; upcoming: SlipToWrite[] } {
  const nowKey = pacificNow(now);
  const bySlot = new Map<string, Request[]>();
  for (const r of requests) {
    if ((r.status !== 'confirmed' && !r.cancelledAt) || !r.slotId) continue;
    bySlot.set(r.slotId, [...(bySlot.get(r.slotId) ?? []), r]);
  }
  const slotOf = new Map(slots.map((s) => [s.id, s]));
  const written = new Set(records.map((x) => `${x.requestId}@${x.lessonAt}`));
  const due: SlipToWrite[] = [];
  const upcoming: SlipToWrite[] = [];
  for (const [slotId, group] of bySlot) {
    const slot = slotOf.get(slotId);
    if (!slot) continue;
    for (const date of lessonDates(slot, now)) {
      // Only the swimmers whose booking covers this date.
      const booked = group.filter((r) => bookingCovers(r, date));
      if (!booked.length) continue;
      const done = group.some((r) => written.has(`${r.id}@${date}`));
      if (!done) (date > nowKey ? upcoming : due).push({ slotId, date, requests: booked });
    }
  }
  return {
    due: due.sort((a, b) => b.date.localeCompare(a.date)),
    upcoming: upcoming.sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export function isComplete(x: LessonRecord) {
  return !!(x.signedAt && x.instructorSignedAt);
}

/** Filled in, but still waiting on a signature (or reported by the parent). */
export function savedSlips(records: LessonRecord[]) {
  return records.filter((x) => !isComplete(x) && !x.voucherId).sort((a, b) => b.lessonAt.localeCompare(a.lessonAt));
}

/** Signed by both sides. */
export function submittedSlips(records: LessonRecord[]) {
  return records.filter(isComplete).sort((a, b) => b.lessonAt.localeCompare(a.lessonAt));
}

/** Where a saved slip is stuck, in a few words. */
export function slipStatus(x: LessonRecord): { label: string; tone: 'waiting' | 'problem' | 'done' } {
  if (x.disputedAt) return { label: 'Reported', tone: 'problem' };
  if (!x.instructorSignedAt) return { label: 'Needs your signature', tone: 'waiting' };
  if (!x.signedAt) return { label: 'Waiting for parent', tone: 'waiting' };
  if (x.voucherId) return { label: 'Turned in', tone: 'done' };
  return { label: 'Ready to turn in', tone: 'done' };
}
