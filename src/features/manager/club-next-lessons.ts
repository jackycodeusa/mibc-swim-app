import { getCalendar, getInstructors } from '@/data/api';
import { useData } from '@/data/use-data';
import { addDays, dateKey, fromKey } from '@/features/calendar/dates';
import { buildEvents, type CalendarEvent } from '@/features/calendar/events';
import { bookedAhead } from '@/features/calendar/next-lesson';

/** Lessons of each kind to ask for on one day: today's first, then a few of each day after. */
const TODAY = 40;
const MOST = 2000;
const LATER = 4;

/** The club's booked lessons coming up, soonest first, for the manager's first page. */
export function useClubNextLessons(open: boolean, now: string) {
  const today = now.slice(0, 10);
  const { data } = useData(async () => {
    if (!open) return undefined;
    const instructors = await getInstructors();
    const load = async (from: string, to: string, each: number) => {
      const page = await getCalendar({ from, to, each });
      const shown = new Set(page.events);
      const booked = buildEvents({ ...page, instructors }).filter((e) => shown.has(e.id) && e.kind === 'booked');
      return { booked, all: (page.counts[from]?.booked ?? 0) <= each };
    };
    const day = (n: number) => dateKey(addDays(fromKey(today), n));

    let each = TODAY;
    let first = await load(today, today, each);
    // Late on a very busy day, the first lessons of today are all over: ask for more of it.
    while (!first.all && each < MOST && !bookedAhead(first.booked, now).length) {
      each = Math.min(each * 5, MOST);
      first = await load(today, today, each);
    }
    const lessons: CalendarEvent[] = [...first.booked, ...(await load(day(1), day(14), LATER)).booked];
    // A quiet stretch, like a holiday break: look further ahead.
    if (!bookedAhead(lessons, now).length) lessons.push(...(await load(day(15), day(60), 1)).booked);
    return lessons;
  }, [open, today]);
  return { lessons: bookedAhead(data ?? [], now), loaded: data !== undefined };
}
