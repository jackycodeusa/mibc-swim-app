/** Checks for group programs, shared by both backends and the manager's form. */
import type { GroupProgram } from '@/types/booking';

import type { GroupProgramInput } from '@/data/api-types';

export const SEASON_LABEL: Record<GroupProgram['season'], string> = {
  summer: 'Summer',
  'school-year': 'School year',
  offseason: 'Offseason',
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** "2027-02-28" is a real date; "2027-02-31" and "2027-13-45" aren't. */
function realDate(key: string) {
  if (!DATE.test(key)) return false;
  const d = new Date(`${key}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === key;
}

/** What's wrong with a program a manager filled in, or undefined. */
export function checkProgram(p: GroupProgramInput): string | undefined {
  if (!p.name.trim()) return 'Give the program a name.';
  if (!p.schedule.trim()) return 'Say when it meets, for example “Mon and Wed, 4:00 to 4:45 PM”.';
  if (p.name.trim().length > 120) return 'Keep the name under 120 characters.';
  if (!realDate(p.startsOn) || !realDate(p.endsOn)) return 'Enter the first and last dates as YYYY-MM-DD (real dates).';
  if (p.endsOn < p.startsOn) return 'The last date is before the first date.';
  if (!Number.isInteger(p.capacity) || p.capacity < 1 || p.capacity > 500) return 'Enter how many swimmers fit (1 to 500).';
  for (const age of [p.minAge, p.maxAge]) {
    if (age !== undefined && !(Number.isInteger(age) && age >= 0 && age <= 99)) return 'Enter ages as whole numbers from 0 to 99.';
  }
  if (p.minAge !== undefined && p.maxAge !== undefined && p.maxAge < p.minAge) return 'The oldest age is below the youngest age.';
  if (p.priceCents !== undefined && !(Number.isInteger(p.priceCents) && p.priceCents >= 0 && p.priceCents <= 1_000_000)) {
    return 'Enter a price from $0 to $10,000.';
  }
  return undefined;
}

/** Why a swimmer of this age can't join, or undefined. */
export function programAgeProblem(p: Pick<GroupProgram, 'minAge' | 'maxAge'>, age: number): string | undefined {
  if (p.minAge !== undefined && age < p.minAge) return `This program starts at age ${p.minAge}.`;
  if (p.maxAge !== undefined && age > p.maxAge) return `This program is for ages up to ${p.maxAge}.`;
  return undefined;
}

export function ageText(p: Pick<GroupProgram, 'minAge' | 'maxAge'>) {
  if (p.minAge !== undefined && p.maxAge !== undefined) return `Ages ${p.minAge} to ${p.maxAge}`;
  if (p.minAge !== undefined) return `Ages ${p.minAge} and up`;
  if (p.maxAge !== undefined) return `Up to age ${p.maxAge}`;
  return 'All ages';
}
