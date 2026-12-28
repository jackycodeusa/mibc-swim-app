/**
 * Plain date helpers shared by every calendar in the app (family, instructor,
 * manager). Times are local, matching how slot.start is stored.
 */

/** Which calendar layout is showing. */
export type CalendarMode = 'day' | 'week' | 'month';

/** "2027-01-12" for a local date. Slot starts are local times, so this matches slot.start. */
export function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Date key of anything with a local ISO `start`, e.g. a slot. */
export function startDateKey(item: { start: string }): string {
  return item.start.slice(0, 10);
}

/** Midnight local time for a date key. */
export function fromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

export function addMonths(d: Date, months: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + months, 1);
}

/** Sunday that starts the week containing d. */
export function startOfWeek(d: Date): Date {
  return addDays(d, -d.getDay());
}

/** Move the anchor date one step in the current mode. */
export function step(anchor: Date, mode: CalendarMode, direction: 1 | -1): Date {
  if (mode === 'day') return addDays(anchor, direction);
  if (mode === 'week') return addDays(anchor, 7 * direction);
  return addMonths(anchor, direction);
}

/** The 7 days of the week containing anchor, Sunday first. */
export function weekDays(anchor: Date): Date[] {
  const start = startOfWeek(anchor);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/**
 * Weeks to draw for the month containing anchor, Sunday first. Days from the
 * previous or next month are null so the grid lines up.
 */
export function monthGrid(anchor: Date): (Date | null)[][] {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const daysInMonth = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = Array.from({ length: first.getDay() }, () => null);
  for (let i = 1; i <= daysInMonth; i++) cells.push(new Date(anchor.getFullYear(), anchor.getMonth(), i));
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (Date | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** The first and last day of the full weeks a month is drawn with. */
export function monthRange(anchor: Date): [string, string] {
  const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  return [
    dateKey(startOfWeek(new Date(anchor.getFullYear(), anchor.getMonth(), 1))),
    dateKey(addDays(startOfWeek(last), 6)),
  ];
}

/** Items grouped by date key, each day sorted by start time. */
export function groupByDay<T extends { start: string }>(items: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of [...items].sort((a, b) => a.start.localeCompare(b.start))) {
    const key = startDateKey(item);
    const day = map.get(key);
    if (day) day.push(item);
    else map.set(key, [item]);
  }
  return map;
}

export function sameDay(a: Date, b: Date): boolean {
  return dateKey(a) === dateKey(b);
}

/** Heading for the current range, e.g. "Tue, Jan 12", "Jan 10 – 16" or "January 2027". */
export function rangeLabel(anchor: Date, mode: CalendarMode): string {
  if (mode === 'day') {
    return anchor.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  }
  if (mode === 'month') {
    return anchor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }
  const [start, , , , , , end] = weekDays(anchor);
  const startText = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const endText =
    start.getMonth() === end.getMonth()
      ? String(end.getDate())
      : end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${startText} – ${endText}`;
}

/** "4:00 PM" */
export function formatTime(iso: string | Date): string {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', hour12: true, minute: '2-digit' });
}

/** "4 PM" or "4:30 PM", short enough for a calendar cell. */
export function formatShortTime(iso: string | Date): string {
  const d = new Date(iso);
  return d.toLocaleTimeString('en-US', { hour: 'numeric', hour12: true, minute: d.getMinutes() ? '2-digit' : undefined });
}

/** "4:00 – 4:30 PM" */
export function formatTimeRange(start: string, lengthMinutes: number): string {
  const s = new Date(start);
  const e = new Date(s.getTime() + lengthMinutes * 60_000);
  const sameHalf = s.getHours() < 12 === e.getHours() < 12;
  const startText = sameHalf ? formatTime(s).replace(/ [AP]M$/, '') : formatTime(s);
  return `${startText} – ${formatTime(e)}`;
}

/** "Tuesday, January 12" */
export function formatLongDate(d: Date | string): string {
  const date = typeof d === 'string' ? (d.length === 10 ? fromKey(d) : new Date(d)) : d;
  return date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

/**
 * The club's wall-clock time now, "2027-01-12T16:05:00". Lesson starts are
 * stored as Pacific wall-clock times, so compare them with this, not the
 * device clock (same as now() at time zone 'America/Los_Angeles' in SQL).
 */
export function pacificNow(now = new Date()): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

/** True once a lesson (a wall-clock start like slot.start) has started. */
/** Today's date at the club, "2027-01-12" (Pacific), whatever the device's time zone. */
export function pacificToday(now = new Date()): string {
  return pacificNow(now).slice(0, 10);
}

export function lessonStarted(start: string, now = new Date()): boolean {
  return start.slice(0, 19) <= pacificNow(now);
}
