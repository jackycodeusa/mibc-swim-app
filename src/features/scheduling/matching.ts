/**
 * Suggest instructor matches for a swimmer, for the manager to review before
 * an offer goes to the family (the app flow's "waitlist, recurring" path).
 *
 * Uses the swimmer's level (an instructor's assessment ahead of the parent's
 * estimate), age, the family's days and times and their instructor gender
 * preference, plus the instructor's preferred ages, levels taught and open times.
 */
import type { AvailabilityWindow, Family, Instructor, Slot, Swimmer, Weekday } from '@/types/booking';

import { toMinutes } from '@/features/availability/availability';

import { capacity } from './series';

const DAYS: Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** Does this slot ("2027-01-12T16:00:00", club time) sit inside one of the family's usual times? */
export function fitsTimes(slot: Pick<Slot, 'start' | 'lengthMinutes'>, windows: AvailabilityWindow[]): boolean {
  const [y, m, d] = slot.start.slice(0, 10).split('-').map(Number);
  const day = DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const from = toMinutes(slot.start.slice(11, 16));
  return windows.some((w) => w.weekday === day && toMinutes(w.from) <= from && from + slot.lengthMinutes <= toMinutes(w.to));
}

/** The level matching uses: an instructor's assessment beats the parent's estimate. */
export function matchLevel(swimmer: Swimmer) {
  return swimmer.assessedLevel ?? swimmer.parentEstimatedLevel;
}

/** Can this instructor teach this swimmer at all? Active and teaches their level. */
export function isEligible(instructor: Instructor, swimmer: Swimmer): boolean {
  return instructor.active && instructor.levelsTaught.includes(matchLevel(swimmer));
}

export interface Match {
  slot: Slot;
  instructor: Instructor;
  /** Higher is better. */
  score: number;
  /** Plain-English reasons the manager sees, e.g. "Teaches Advanced (coach's assessment)". */
  reasons: string[];
}

/**
 * Open times this swimmer could be offered, best first.
 * `busy` says whether the swimmer already has a lesson at that time.
 */
export function suggestMatches({
  swimmer,
  family,
  instructors,
  slots,
  bookingType = 'recurring',
  busy = () => false,
}: {
  swimmer: Swimmer;
  family?: Family;
  instructors: Instructor[];
  slots: Slot[];
  bookingType?: Slot['bookingType'];
  busy?: (slot: Slot) => boolean;
}): Match[] {
  const level = matchLevel(swimmer);
  const coach = new Map(instructors.map((i) => [i.id, i]));
  const out: Match[] = [];
  for (const slot of slots) {
    if (slot.status !== 'open' || slot.bookingType !== bookingType) continue;
    const instructor = coach.get(slot.instructorId);
    if (!instructor || !isEligible(instructor, swimmer) || busy(slot)) continue;

    let score = 50;
    const reasons = [`Teaches ${level.replace('-', ' ')}${swimmer.assessedLevel ? ' (coach’s assessment)' : ''}`];
    const { min, max } = instructor.preferredAges;
    if (swimmer.age >= min && swimmer.age <= max) {
      score += 25;
      reasons.push(`Prefers ages ${min}–${max}`);
    } else {
      score -= 15;
      reasons.push(`Outside preferred ages ${min}–${max}`);
    }
    const times = family?.preferredTimes ?? [];
    if (times.length) {
      if (fitsTimes(slot, times)) {
        score += 20;
        reasons.push('Fits the family’s usual days and times');
      } else {
        score -= 25;
        reasons.push('Outside the family’s usual times');
      }
    }
    const pref = family?.preferredInstructorGender;
    if (pref && pref !== 'unspecified') {
      if (instructor.gender === pref) {
        score += 15;
        reasons.push('Matches the family’s instructor preference');
      } else score -= 20;
    }
    if (swimmer.assignedInstructorId === instructor.id) {
      score += 20;
      reasons.push('Already the swimmer’s instructor');
    }
    if (capacity(slot) > 1) reasons.push('Semi-private');
    score += Math.min(instructor.yearsExperience, 10);
    out.push({ slot, instructor, score, reasons });
  }
  return out.sort((a, b) => b.score - a.score || a.slot.start.localeCompare(b.slot.start));
}

/**
 * Open one-time times that sit end to end for one instructor on one day,
 * e.g. 4:00, 4:30 and 5:00. A manager offers these back to back.
 */
export function adjacentRuns(slots: Slot[]): Slot[][] {
  const open = slots
    .filter((s) => s.status === 'open' && s.bookingType === 'one-time')
    .sort((a, b) => a.instructorId.localeCompare(b.instructorId) || a.start.localeCompare(b.start));
  const runs: Slot[][] = [];
  for (const s of open) {
    const run = runs[runs.length - 1];
    const prev = run?.[run.length - 1];
    const prevEnd = prev ? new Date(prev.start).getTime() + prev.lengthMinutes * 60000 : NaN;
    if (prev && prev.instructorId === s.instructorId && prevEnd === new Date(s.start).getTime()) run.push(s);
    else runs.push([s]);
  }
  return runs.filter((r) => r.length > 1);
}
