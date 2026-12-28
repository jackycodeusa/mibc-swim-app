import type { Request, Slot } from '@/types/booking';

import { addMinutesTo, occurrences } from './series';

/**
 * Where a request stands in time, so lists can put what's coming up first and
 * keep finished lessons apart. `now` is the club's wall-clock time (pacificNow()).
 */
export interface TimedRequest {
  request: Request;
  slot?: Slot;
  /** The next lesson date, or the last one when they're all over. Undefined with no set time. */
  when?: string;
  /** Every lesson date has passed, or the request was cancelled. */
  over: boolean;
  /** What StatusPill should show: a booked lesson that's over reads "Done". */
  status: string;
}

export function timeRequest(request: Request, slot: Slot | undefined, now: string): TimedRequest {
  const dates = slot ? occurrences(slot).map((o) => o.start) : [];
  // A booked lesson isn't over until it ends. Any other request is once its time starts.
  const until = (d: string) => (slot && request.status === 'confirmed' ? addMinutesTo(d, slot.lengthMinutes) : d);
  const next = dates.find((d) => until(d) >= now);
  const passed = dates.length > 0 && !next;
  const status = !passed
    ? request.status
    : request.status === 'confirmed'
      ? 'done'
      : request.status === 'pending' || request.status === 'approved'
        ? 'passed'
        : request.status;
  return {
    request,
    slot,
    when: next ?? dates[dates.length - 1] ?? slot?.start,
    over: passed || request.status === 'cancelled',
    status,
  };
}

/** Splits requests into what's still ahead (soonest first, no set time last) and what's over (newest first). */
export function splitRequests(requests: Request[], slots: Slot[] | undefined, now: string) {
  const byId = new Map(slots?.map((s) => [s.id, s]));
  const all = requests.map((r) => timeRequest(r, r.slotId ? byId.get(r.slotId) : undefined, now));
  return {
    ahead: all.filter((t) => !t.over).sort((a, b) => (a.when ?? '~').localeCompare(b.when ?? '~')),
    over: all.filter((t) => t.over).sort((a, b) => (b.when ?? '').localeCompare(a.when ?? '')),
  };
}
