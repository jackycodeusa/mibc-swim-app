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

function localNow(now: Date) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}

/** Paid lessons with no slip yet: ones that already happened (due), and ones coming up. */
export function slipsToWrite(
  requests: Request[],
  slots: Slot[],
  records: LessonRecord[],
  now = new Date(),
): { due: SlipToWrite[]; upcoming: SlipToWrite[] } {
  const nowKey = localNow(now);
  const bySlot = new Map<string, Request[]>();
  for (const r of requests) {
    if (r.status !== 'confirmed' || !r.slotId) continue;
    bySlot.set(r.slotId, [...(bySlot.get(r.slotId) ?? []), r]);
  }
  const due: SlipToWrite[] = [];
  const upcoming: SlipToWrite[] = [];
  for (const [slotId, group] of bySlot) {
    const slot = slots.find((s) => s.id === slotId);
    if (!slot) continue;
    const ids = new Set(group.map((r) => r.id));
    for (const date of lessonDates(slot, now)) {
      const done = records.some((x) => ids.has(x.requestId) && x.lessonAt === date);
      if (!done) (date > nowKey ? upcoming : due).push({ slotId, date, requests: group });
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
