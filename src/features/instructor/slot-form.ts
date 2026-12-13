import type { NewSlot } from '@/data/api';
import { firstClash, weekdayOf } from '@/features/scheduling/series';
import type { BookingType, LessonLength, LessonType, Slot } from '@/types/booking';

/** What the instructor types into the slot editor. */
export interface SlotFormValues {
  date: string; // YYYY-MM-DD (the first lesson, for a weekly series)
  time: string; // HH:mm, 24-hour
  lengthMinutes: LessonLength;
  note: string;
  /** One-time, or the same time every week. One-time when unset. */
  bookingType?: BookingType;
  /** Last lesson date of a weekly series, YYYY-MM-DD. */
  endDate?: string;
  /** Private when unset. */
  lessonType?: LessonType;
}

export type SlotFormErrors = Partial<Record<keyof SlotFormValues, string>>;

export type SlotFormResult =
  | { ok: true; slot: NewSlot }
  | { ok: false; errors: SlotFormErrors };

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** Earliest and latest lesson start times the pool allows (24-hour). */
export const POOL_OPEN = '06:00';
export const POOL_CLOSE = '21:00';

/**
 * Check the form and turn it into a NewSlot for createSlot().
 * `now` is passed in so tests can use a fixed date.
 */
export function parseSlotForm(
  values: SlotFormValues,
  instructorId: string,
  now: Date = new Date(),
): SlotFormResult {
  const errors: SlotFormErrors = {};

  const dateMatch = DATE_RE.exec(values.date.trim());
  let validDate = false;
  if (!dateMatch) {
    errors.date = 'Use the format YYYY-MM-DD, for example 2027-01-16.';
  } else {
    const [, y, m, d] = dateMatch.map(Number);
    const check = new Date(y, m - 1, d);
    validDate = check.getFullYear() === y && check.getMonth() === m - 1 && check.getDate() === d;
    if (!validDate) errors.date = 'That date does not exist.';
  }

  const timeMatch = TIME_RE.exec(values.time.trim());
  let hh = 0;
  let mm = 0;
  if (!timeMatch) {
    errors.time = 'Use 24-hour time, for example 16:30.';
  } else {
    hh = Number(timeMatch[1]);
    mm = Number(timeMatch[2]);
    const startMin = hh * 60 + mm;
    const [openH, openM] = POOL_OPEN.split(':').map(Number);
    const [closeH, closeM] = POOL_CLOSE.split(':').map(Number);
    if (startMin < openH * 60 + openM || startMin + values.lengthMinutes > closeH * 60 + closeM) {
      errors.time = `Lessons must fit between ${POOL_OPEN} and ${POOL_CLOSE}.`;
    }
  }

  if (values.lengthMinutes !== 30 && values.lengthMinutes !== 60) {
    errors.lengthMinutes = 'Choose 30 or 60 minutes.';
  }

  if (values.note.length > 120) errors.note = 'Keep the note under 120 characters.';

  const weekly = values.bookingType === 'recurring';
  const endDate = (values.endDate ?? '').trim();
  if (weekly) {
    const m = DATE_RE.exec(endDate);
    if (!m) errors.endDate = 'Use the format YYYY-MM-DD for the last lesson.';
    else if (dateMatch && endDate < values.date.trim()) errors.endDate = 'The last lesson is before the first one.';
    else if (dateMatch && endDate > addYear(values.date.trim())) errors.endDate = 'Keep a series to one year or less.';
  }

  let start: Date | undefined;
  if (dateMatch && validDate && timeMatch) {
    const [, y, m, d] = dateMatch.map(Number);
    start = new Date(y, m - 1, d, hh, mm);
    if (start.getTime() <= now.getTime() && !errors.time) {
      errors.date = 'Pick a time in the future.';
    }
  }

  if (Object.keys(errors).length > 0 || !start) return { ok: false, errors };

  const pad = (n: number) => String(n).padStart(2, '0');
  // Pacific wall-clock time, no timezone, matching the sample data format.
  const startText = `${values.date.trim()}T${pad(hh)}:${pad(mm)}:00`;
  return {
    ok: true,
    slot: {
      instructorId,
      start: startText,
      lengthMinutes: values.lengthMinutes,
      bookingType: weekly ? 'recurring' : 'one-time',
      recurrence: weekly
        ? { weekday: weekdayOf(startText), startTime: `${pad(hh)}:${pad(mm)}`, startDate: values.date.trim(), endDate }
        : undefined,
      lessonType: values.lessonType ?? 'private',
      note: values.note.trim() || undefined,
    },
  };
}

function addYear(date: string) {
  return `${Number(date.slice(0, 4)) + 1}${date.slice(4)}`;
}

/**
 * The first date the new slot overlaps one of the instructor's existing
 * (not cancelled) slots, checking every week of a series. Undefined if none.
 */
export function firstOverlap(slot: NewSlot, existing: Slot[]) {
  for (const x of existing) {
    if (x.status === 'cancelled') continue;
    const clash = firstClash(slot, x);
    if (clash) return clash;
  }
  return undefined;
}

/** Does the new slot overlap one of the instructor's existing (not cancelled) slots? */
export function overlapsExisting(
  slot: Pick<NewSlot, 'start' | 'lengthMinutes'>,
  existing: { start: string; lengthMinutes: number; status: string }[],
): boolean {
  const s = new Date(slot.start).getTime();
  const e = s + slot.lengthMinutes * 60_000;
  return existing.some((x) => {
    if (x.status === 'cancelled') return false;
    const xs = new Date(x.start).getTime();
    const xe = xs + x.lengthMinutes * 60_000;
    return s < xe && xs < e;
  });
}
