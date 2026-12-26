import type { NewSlot } from '@/data/api';
import { pacificNow } from '@/features/calendar/dates';
import { addDaysTo, firstClash, MAX_SERIES_WEEKS, weekdayOf } from '@/features/scheduling/series';
import type { BookingType, LessonLength, LessonType, Slot } from '@/types/booking';

/** What the instructor types into the slot editor. */
export interface SlotFormValues {
  date: string; // MM/DD/YYYY as typed (the first lesson, for a weekly series)
  time: string; // HH:mm, picked from a 12-hour list
  lengthMinutes: LessonLength;
  note: string;
  /** One-time, or the same time every week. One-time when unset. */
  bookingType?: BookingType;
  /** Last lesson date of a weekly series, MM/DD/YYYY. */
  endDate?: string;
  /** Private when unset. */
  lessonType?: LessonType;
}

export type SlotFormErrors = Partial<Record<keyof SlotFormValues, string>>;

export type SlotFormResult =
  | { ok: true; slot: NewSlot }
  | { ok: false; errors: SlotFormErrors };

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const US_DATE_RE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

/** "01/16/2027" (or "2027-01-16") -> "2027-01-16". Anything else is returned as typed, and fails the date check. */
export function isoFromUsDate(text: string) {
  const t = text.trim();
  const us = US_DATE_RE.exec(t);
  if (us) return `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}`;
  return t;
}

/** "2027-01-16" -> "01/16/2027" */
export function usFromIsoDate(iso: string) {
  const m = DATE_RE.exec(iso.slice(0, 10));
  return m ? `${m[2]}/${m[3]}/${m[1]}` : iso;
}

/** Adds the slashes while someone types a date: "011620" -> "01/16/20". */
export function typeUsDate(text: string) {
  const digits = text.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** "16:30" -> "4:30 PM" */
export function twelveHour(time: string) {
  const [h, m] = time.split(':').map(Number);
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/**
 * Every start time the pool allows, 15 minutes apart, as dropdown choices.
 * With a lesson length, only times that let the lesson end by closing.
 */
export function startTimeOptions(lengthMinutes = 15) {
  const [openH, openM] = POOL_OPEN.split(':').map(Number);
  const [closeH, closeM] = POOL_CLOSE.split(':').map(Number);
  const out: { value: string; label: string }[] = [];
  for (let t = openH * 60 + openM; t + lengthMinutes <= closeH * 60 + closeM; t += 15) {
    const value = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    out.push({ value, label: twelveHour(value) });
  }
  return out;
}
const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** Is "2027-02-28" a real calendar date? ("2027-02-30" isn't.) */
export function isRealDate(iso: string) {
  const m = DATE_RE.exec(iso.trim());
  if (!m) return false;
  const [, y, mo, d] = m.map(Number);
  const check = new Date(y, mo - 1, d);
  return check.getFullYear() === y && check.getMonth() === mo - 1 && check.getDate() === d;
}

/** Does a lesson starting at "HH:mm" and lasting `lengthMinutes` fit in pool hours? */
export function fitsPoolHours(time: string, lengthMinutes: number) {
  const t = TIME_RE.exec(time.trim());
  if (!t) return false;
  const start = Number(t[1]) * 60 + Number(t[2]);
  const [openH, openM] = POOL_OPEN.split(':').map(Number);
  const [closeH, closeM] = POOL_CLOSE.split(':').map(Number);
  return start >= openH * 60 + openM && start + lengthMinutes <= closeH * 60 + closeM;
}

/** Earliest and latest lesson start times the pool allows (24-hour). */
export const POOL_OPEN = '06:00';
export const POOL_CLOSE = '21:00';

/**
 * Can one week of a weekly series be moved (or skipped, when `newStart` is
 * null)? `start` is when that week's lesson is now (moved or usual). A week
 * that has already started keeps its time: it may have a lesson slip.
 * Returns a problem to show, or undefined. Used by the screen and the backend.
 */
export function checkMove(start: string, newStart: string | null, lengthMinutes: number, now: Date = new Date()) {
  const nowText = pacificNow(now);
  if (start <= nowText) return 'This week’s lesson has already started, so it can’t be changed.';
  if (newStart === null) return undefined;
  if (!isRealDate(newStart.slice(0, 10))) return 'That date does not exist.';
  if (!fitsPoolHours(newStart.slice(11, 16), lengthMinutes)) {
    return `Lessons must fit between ${twelveHour(POOL_OPEN)} and ${twelveHour(POOL_CLOSE)}.`;
  }
  if (newStart <= nowText) return 'Pick a time in the future.';
  return undefined;
}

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
  values = { ...values, date: isoFromUsDate(values.date), endDate: values.endDate === undefined ? undefined : isoFromUsDate(values.endDate) };

  const dateMatch = DATE_RE.exec(values.date.trim());
  let validDate = false;
  if (!dateMatch) {
    errors.date = 'Pick a date, or type it as month/day/year, like 01/16/2027.';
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
    errors.time = 'Pick a start time.';
  } else {
    hh = Number(timeMatch[1]);
    mm = Number(timeMatch[2]);
    const startMin = hh * 60 + mm;
    const [openH, openM] = POOL_OPEN.split(':').map(Number);
    const [closeH, closeM] = POOL_CLOSE.split(':').map(Number);
    if (startMin < openH * 60 + openM || startMin + values.lengthMinutes > closeH * 60 + closeM) {
      errors.time = `Lessons must fit between ${twelveHour(POOL_OPEN)} and ${twelveHour(POOL_CLOSE)}.`;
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
    if (!m) errors.endDate = 'Pick the last lesson date, or type it as month/day/year, like 03/10/2027.';
    else if (!isRealDate(endDate)) errors.endDate = 'That date does not exist.';
    else if (dateMatch && endDate < values.date.trim()) errors.endDate = 'The last lesson is before the first one.';
    else if (validDate && endDate > addDaysTo(`${values.date.trim()}T00:00:00`, 7 * (MAX_SERIES_WEEKS - 1)).slice(0, 10)) {
      errors.endDate = `A weekly series can be at most ${MAX_SERIES_WEEKS} weeks long.`;
    }
  }

  const pad = (n: number) => String(n).padStart(2, '0');
  // Pacific wall-clock time, no timezone, matching the sample data format.
  const startText = `${values.date.trim()}T${pad(hh)}:${pad(mm)}:00`;
  const hasStart = !!(dateMatch && validDate && timeMatch);
  // Compare with the club's clock, not the device's, so it is right from any time zone.
  if (hasStart && startText <= pacificNow(now) && !errors.time) {
    errors.date = 'Pick a time in the future.';
  }

  if (Object.keys(errors).length > 0 || !hasStart) return { ok: false, errors };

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
