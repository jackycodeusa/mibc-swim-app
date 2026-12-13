import { Linking } from 'react-native';

import type { CalendarEvent } from '@/features/calendar/events';
import { LEVEL_LABEL, repeatText } from '@/features/calendar/events';

import { addMinutes } from '../../../supabase/functions/_shared/records';

/** Optional pool address for calendar events. Set EXPO_PUBLIC_CLUB_LOCATION in .env. */
const LOCATION = process.env.EXPO_PUBLIC_CLUB_LOCATION ?? '';

const compact = (iso: string) => iso.slice(0, 19).replace(/[-:]/g, '');
const WEEKDAY: Record<string, string> = { mon: 'MO', tue: 'TU', wed: 'WE', thu: 'TH', fri: 'FR', sat: 'SA', sun: 'SU' };

/**
 * A Google Calendar "add event" link with every detail of the lesson filled
 * in. Opens Google Calendar (app or website) with the event ready to save.
 * `forStaff` adds the parent's phone and email for the instructor.
 */
export function googleCalendarUrl(e: CalendarEvent, forStaff: boolean): string {
  const s = e.swimmer;
  const level = s ? LEVEL_LABEL[s.assessedLevel ?? s.parentEstimatedLevel] : undefined;
  const details = [
    s && `Swimmer: ${s.name}${s.pronouns ? ` (${s.pronouns})` : ''}, age ${s.age}`,
    level && `Level: ${level}`,
    s?.goals && `Goals: ${s.goals}`,
    e.instructor && `Instructor: ${e.instructor.name}`,
    forStaff && e.family && `Parent or guardian: ${e.family.guardianName}, ${e.family.phone}, ${e.family.email}`,
    `Length: ${e.lengthMinutes} minutes`,
    `Repeats: ${repeatText(e.slot)}`,
    e.slot.note && `Note: ${e.slot.note}`,
    e.request && `Booking ID: ${e.request.id}`,
  ]
    .filter(Boolean)
    .join('\n');

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Swim lesson: ${s?.name ?? 'lesson'} with ${e.instructor?.name ?? 'instructor'}`,
    dates: `${compact(e.start)}/${compact(addMinutes(e.start, e.lengthMinutes))}`,
    ctz: 'America/Los_Angeles',
    details,
  });
  if (LOCATION) params.set('location', LOCATION);
  const r = e.slot.recurrence;
  if (e.slot.bookingType === 'recurring' && r) {
    const until = r.endDate ? `;UNTIL=${r.endDate.replace(/-/g, '')}T235959` : '';
    params.set('recur', `RRULE:FREQ=WEEKLY;BYDAY=${WEEKDAY[r.weekday]}${until}`);
  }
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function openInGoogleCalendar(e: CalendarEvent, forStaff = false) {
  return Linking.openURL(googleCalendarUrl(e, forStaff));
}
