import type { Slot } from '@/types/booking';

/** Which calendar layout the family is looking at. */
export type CalendarMode = 'day' | 'week' | 'month';

/** "2027-01-12" for a local date. Slot starts are local times, so this matches slot.start. */
export function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function slotDateKey(slot: Slot): string {
  return slot.start.slice(0, 10);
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

/** Slots grouped by date key, each day sorted by start time. */
export function groupByDay(slots: Slot[]): Map<string, Slot[]> {
  const map = new Map<string, Slot[]>();
  for (const slot of [...slots].sort((a, b) => a.start.localeCompare(b.start))) {
    const key = slotDateKey(slot);
    map.set(key, [...(map.get(key) ?? []), slot]);
  }
  return map;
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
export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}
