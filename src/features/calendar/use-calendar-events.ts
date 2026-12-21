import { getFamilies, getFamily, getInstructors, getRequests, getSlots, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import type { Family, Role } from '@/types/booking';

import { pacificNow } from './dates';
import { buildEvents, type CalendarEvent } from './events';

/**
 * Load the lessons a role should see on its calendar, through the data layer
 * only, so it works the same with the sample data or a real backend.
 *
 * - family:     open times anyone can request, plus the family's own lessons
 * - instructor: every time this instructor opened, whatever its status
 * - manager:    every time from every instructor
 */
export function useCalendarEvents(role: Role, accountId: string) {
  const { data, loading, error } = useData(async () => {
    const [slots, requests, instructors, swimmers] = await Promise.all([
      role === 'instructor' ? getSlots({ instructorId: accountId }) : getSlots(),
      role === 'family'
        ? getRequests({ familyId: accountId })
        : role === 'instructor'
          ? getRequests({ instructorId: accountId })
          : getRequests(),
      getInstructors(),
      role === 'family' ? getSwimmers({ familyId: accountId }) : getSwimmers(),
    ]);

    // Staff: one list of families, not one request per family on the calendar.
    const families: Family[] =
      role === 'family' ? [await getFamily(accountId).catch(() => undefined)].filter((f): f is Family => !!f) : await getFamilies();

    let events = buildEvents({
      slots,
      requests,
      instructors,
      swimmers,
      families,
      myFamilyId: role === 'family' ? accountId : undefined,
    });
    // Families see open times still ahead (a time that has passed can't be booked) and their own lessons.
    const now = pacificNow();
    if (role === 'family') events = events.filter((e) => (e.kind === 'open' && e.start > now) || e.mine);
    return events;
  }, [role, accountId]);

  /** `loaded` stays false until the first load finishes, so screens can show a placeholder instead of zeros. */
  return { events: data ?? ([] as CalendarEvent[]), loading, loaded: data !== undefined, error };
}
