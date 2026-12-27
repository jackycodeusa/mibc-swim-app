import type { Family } from '@/types/booking';

/** "Morgan family" from "Pat Morgan". */
export function familyName(f: Family) {
  const last = f.guardianName.trim().split(/\s+/).pop();
  // An account that hasn't been set up is named "New Family": don't say "Family family".
  return last && !/^family$/i.test(last) ? `${last} family` : last ? f.guardianName.trim() : 'Family';
}
