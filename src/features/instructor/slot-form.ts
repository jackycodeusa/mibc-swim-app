import type { NewSlot } from '@/data/api';
import type { LessonLength } from '@/types/booking';

/** What the instructor types into the one-time slot editor. */
export interface SlotFormValues {
  date: string; // YYYY-MM-DD
  time: string; // HH:mm, 24-hour
  lengthMinutes: LessonLength;
  note: string;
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
  return {
    ok: true,
    slot: {
      instructorId,
      // Local wall-clock time, no timezone, matching the sample data format.
      start: `${values.date.trim()}T${pad(hh)}:${pad(mm)}:00`,
      lengthMinutes: values.lengthMinutes,
      bookingType: 'one-time',
      note: values.note.trim() || undefined,
    },
  };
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
