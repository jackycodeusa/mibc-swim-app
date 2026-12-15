/**
 * Charge to member account: how a lesson charge is described on the club's
 * monthly member statement. Same wording as public.charge_to_member_account()
 * in supabase/team-features.sql.
 */
import type { MemberCharge, Request } from '@/types/booking';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "2027-01-11T15:30:00" -> "Mon Jan 11". */
function shortDate(start: string) {
  const [y, m, d] = start.slice(0, 10).split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAYS[day]} ${MONTHS[m - 1]} ${d}`;
}

/** The statement month a charge made now goes on, in Pacific time: "2027-01". */
export function billingMonthOf(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit' }).formatToParts(
    new Date(iso),
  );
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}`;
}

/** "2027-01" -> "January 2027". */
export function monthName(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const long = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return `${long[m - 1] ?? month} ${y}`;
}

/** One lesson on the statement, e.g. "Ellie Example, 30-minute private lesson with Coach Rowan Tide, Mon Jan 11". */
export function describeChargeLesson(
  swimmer: string | undefined,
  r: Pick<Request, 'lengthMinutes' | 'lessonType'>,
  instructor: string | undefined,
  start: string | undefined,
): string {
  const kind = r.lessonType === 'semi-private' ? 'semi-private' : 'private';
  return [swimmer, `${r.lengthMinutes}-minute ${kind} lesson${instructor ? ` with ${instructor}` : ''}`, start ? shortDate(start) : undefined]
    .filter(Boolean)
    .join(', ');
}

/** Total of a list of charges, in cents. */
export const totalCents = (charges: Pick<MemberCharge, 'amountCents'>[]) => charges.reduce((n, c) => n + c.amountCents, 0);
