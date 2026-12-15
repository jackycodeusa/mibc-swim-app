/**
 * Weekly availability: blocks of time someone can teach every week.
 * Plain helpers shared by the setup screens and both backends.
 */
import type { AvailabilityWindow, Weekday } from '@/types/booking';

export const WEEKDAYS: { value: Weekday; short: string; long: string }[] = [
  { value: 'mon', short: 'Mon', long: 'Monday' },
  { value: 'tue', short: 'Tue', long: 'Tuesday' },
  { value: 'wed', short: 'Wed', long: 'Wednesday' },
  { value: 'thu', short: 'Thu', long: 'Thursday' },
  { value: 'fri', short: 'Fri', long: 'Friday' },
  { value: 'sat', short: 'Sat', long: 'Saturday' },
  { value: 'sun', short: 'Sun', long: 'Sunday' },
];

/** Earliest and latest times on the pickers (the pool's hours), in 30-minute steps. */
export const FIRST_TIME = '06:00';
export const LAST_TIME = '21:00';
export const STEP_MINUTES = 30;

export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export const fromMinutes = (mins: number) =>
  `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

/** "15:30" -> "3:30 PM". */
export function formatTime(hhmm: string) {
  const mins = toMinutes(hhmm);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** Move a time by a number of 30-minute steps, kept within the pool's hours. */
export function stepTime(hhmm: string, steps: number) {
  const next = toMinutes(hhmm) + steps * STEP_MINUTES;
  return fromMinutes(Math.min(toMinutes(LAST_TIME), Math.max(toMinutes(FIRST_TIME), next)));
}

/** Sorted by day of the week, then start time. */
export function sortWindows(windows: AvailabilityWindow[]) {
  const order = (d: Weekday) => WEEKDAYS.findIndex((w) => w.value === d);
  return [...windows].sort((a, b) => order(a.weekday) - order(b.weekday) || toMinutes(a.from) - toMinutes(b.from));
}

/** A problem with the availability, in words for the person, or undefined when it's fine. */
export function checkAvailability(windows: AvailabilityWindow[]): string | undefined {
  const sorted = sortWindows(windows);
  for (let i = 0; i < sorted.length; i += 1) {
    const w = sorted[i];
    const day = WEEKDAYS.find((d) => d.value === w.weekday)?.long ?? w.weekday;
    if (!/^\d{2}:\d{2}$/.test(w.from) || !/^\d{2}:\d{2}$/.test(w.to)) return `Pick a start and end time on ${day}.`;
    if (toMinutes(w.to) <= toMinutes(w.from)) return `On ${day}, the end time has to be after the start time.`;
    if (toMinutes(w.to) - toMinutes(w.from) < 30) return `On ${day}, leave at least 30 minutes for a lesson.`;
    const prev = sorted[i - 1];
    if (prev && prev.weekday === w.weekday && toMinutes(w.from) < toMinutes(prev.to)) {
      return `Two of your times on ${day} overlap. Join them into one, or change one.`;
    }
  }
  return undefined;
}

/** One line per day, e.g. "Tue 3:30 PM to 6:30 PM". */
export function describeAvailability(windows: AvailabilityWindow[] | undefined): string[] {
  if (!windows?.length) return [];
  return sortWindows(windows).map((w) => {
    const day = WEEKDAYS.find((d) => d.value === w.weekday)?.short ?? w.weekday;
    return `${day} ${formatTime(w.from)} to ${formatTime(w.to)}`;
  });
}

/**
 * The times two weekly schedules have in common, at least 30 minutes long
 * (enough for a lesson). Used to match families' preferred times with
 * instructors' availability.
 */
export function sharedTimes(a: AvailabilityWindow[] | undefined, b: AvailabilityWindow[] | undefined): AvailabilityWindow[] {
  const shared: AvailabilityWindow[] = [];
  for (const x of a ?? []) {
    for (const y of b ?? []) {
      if (x.weekday !== y.weekday) continue;
      const from = Math.max(toMinutes(x.from), toMinutes(y.from));
      const to = Math.min(toMinutes(x.to), toMinutes(y.to));
      if (to - from >= 30) shared.push({ weekday: x.weekday, from: fromMinutes(from), to: fromMinutes(to) });
    }
  }
  return sortWindows(shared);
}

/** Total shared minutes a week, for sorting the best matches first. */
export const sharedMinutes = (windows: AvailabilityWindow[]) =>
  windows.reduce((sum, w) => sum + toMinutes(w.to) - toMinutes(w.from), 0);
