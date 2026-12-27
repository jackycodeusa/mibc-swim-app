import { addMinutesTo } from '@/features/scheduling/series';

import { formatTime } from './dates';
import { isOver, type CalendarEvent } from './events';

/** Days between two "2027-01-12" keys. */
const dayNumber = (key: string) =>
  Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10))) / 86_400_000;
const daysUntil = (start: string, now: string) => Math.round(dayNumber(start) - dayNumber(now));

/** "Today", "Tomorrow" or "Tue, Jan 12" */
export function dayLabel(start: string, now: string) {
  const days = daysUntil(start, now);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return new Date(start).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/** The booked lessons that aren't over yet, soonest first. One happening now comes first. */
export function bookedAhead(events: CalendarEvent[], now: string) {
  return events.filter((e) => e.kind === 'booked' && !isOver(e, now)).sort((a, b) => a.start.localeCompare(b.start));
}

/** The time never splits from its AM or PM. */
const clock = (iso: string) => formatTime(iso).replace(/\s/g, '\u00a0');

/** "Tomorrow at 4:00 PM", or "Now, until 4:30 PM" once it has started. */
export function lessonTime(e: CalendarEvent, now: string) {
  if (e.start.slice(0, 16) <= now) return `Now, until ${clock(addMinutesTo(e.start, e.lengthMinutes))}`;
  return `${dayLabel(e.start, now)} at ${clock(e.start)}`;
}

/** The one line a home screen opens with: "Next lesson: tomorrow at 4:00 PM". */
export function nextLessonTitle(e: CalendarEvent, now: string) {
  const time = lessonTime(e, now);
  if (e.start.slice(0, 16) <= now) return `Lesson now, ${time.slice('Now, '.length)}`;
  // On two lines it breaks after "Next lesson:", never inside the date.
  return `Next lesson: ${(daysUntil(e.start, now) < 2 ? time[0].toLowerCase() + time.slice(1) : time).replace(/ (?!at )/g, '\u00a0')}`;
}

/** "In 25 minutes", "In 3 hours" or "In 16 days". Nothing for tomorrow or a lesson that has started. */
export function timeUntil(start: string, now: string) {
  const days = daysUntil(start, now);
  if (days > 1) return `In ${days} days`;
  if (days === 1) return undefined;
  const minutes = Math.round((Date.parse(`${start.slice(0, 16)}Z`) - Date.parse(`${now}Z`)) / 60_000);
  if (minutes <= 0) return undefined;
  if (minutes < 60) return `In ${minutes} minute${minutes === 1 ? '' : 's'}`;
  const hours = Math.round(minutes / 60);
  return `In ${hours} hour${hours === 1 ? '' : 's'}`;
}
