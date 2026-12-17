/** Checks shared by the setup screens, the manager's forms and the in-memory backend. */
import { isPlaceholderName } from '@/data/test-accounts';
import type { Family, Instructor } from '@/types/booking';

/**
 * An instructor account that hasn't finished first-time setup (e.g. the
 * brand-new "New Instructor" test account). Families don't see them, and
 * managers see them marked "Setup not finished".
 */
export const setupUnfinished = (i: Instructor) => i.setupPending ?? isPlaceholderName(i.name);

/** A family account that hasn't finished first-time setup: no swimmers added yet. */
export const familySetupUnfinished = (f: Family) => f.swimmerIds.length === 0 || isPlaceholderName(f.guardianName);

/** Longest name (person or swimmer) the app takes. */
export const NAME_MAX = 80;

/** Longest "other" pronouns a swimmer can have. */
export const PRONOUNS_MAX = 30;

/** Most years of teaching an instructor can enter. */
export const YEARS_MAX = 70;

/** Swimmer ages the club's instructors teach. */
export const SWIMMER_AGES = { min: 3, max: 17 } as const;

/**
 * A phone number in any usual format: digits, spaces, +, -, dots and
 * parentheses, with 7 to 15 digits. Returns a problem to show, or undefined.
 */
export function checkPhone(phone: string, required = false): string | undefined {
  const text = phone.trim();
  if (!text) return required ? 'Enter a phone number the club can reach you on.' : undefined;
  if (!/^[\d\s+().-]+$/.test(text)) return 'A phone number can only have digits, spaces, +, - and parentheses.';
  const digits = text.replace(/\D/g, '').length;
  if (digits < 7 || digits > 15) return 'That phone number doesn’t look complete. Enter 7 to 15 digits, e.g. 206-555-0100.';
  return undefined;
}

/** A swimmer's age, as typed. Returns a problem to show, or undefined. */
export function checkSwimmerAge(age: number, who: string): string | undefined {
  if (!Number.isInteger(age)) return `Enter ${who}’s age as a number.`;
  if (age < SWIMMER_AGES.min || age > SWIMMER_AGES.max) {
    return `Our instructors teach swimmers aged ${SWIMMER_AGES.min} to ${SWIMMER_AGES.max}, so ${who} needs to be in that range. For other ages, please ask the front desk.`;
  }
  return undefined;
}
