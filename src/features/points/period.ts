/**
 * Instructor point balances run for the club's annual period, June 1 to May 31.
 */
import type { PointEntry } from '@/types/booking';

export interface PointPeriod {
  /** "2026-06-01" */
  start: string;
  /** "2027-05-31" */
  end: string;
  /** "June 2026 to May 2027" */
  label: string;
}

/** The period a date falls in (a "2026-12-15" date, or today). */
export function pointPeriod(date = new Date().toISOString().slice(0, 10)): PointPeriod {
  const [y, m] = date.split('-').map(Number);
  const first = m >= 6 ? y : y - 1;
  return { start: `${first}-06-01`, end: `${first + 1}-05-31`, label: `June ${first} to May ${first + 1}` };
}

/** The period before or after this one. */
export function shiftPeriod(p: PointPeriod, by: number): PointPeriod {
  return pointPeriod(`${Number(p.start.slice(0, 4)) + by}-07-01`);
}

export function inPeriod(e: PointEntry, p: PointPeriod) {
  return e.earnedOn >= p.start && e.earnedOn <= p.end;
}

/** Each instructor's balance in the period. */
export function balances(entries: PointEntry[], p: PointPeriod): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of entries) if (inPeriod(e, p)) out.set(e.instructorId, (out.get(e.instructorId) ?? 0) + e.points);
  return out;
}
