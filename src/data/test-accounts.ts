/**
 * Test sign-ins. Fictional people only. The member ID decides the view.
 *
 * Used by both backends: the in-memory sample data, and the Supabase test
 * project (scripts/make-sample-sql.ts writes these into supabase/sample-data.sql).
 * Every test account uses TEST_PASSWORD. Real logins come later.
 */
import type { Role } from '@/types/booking';

/** Left out (blank) when the app is built for the club's database, so a store build doesn't carry it. */
export const TEST_PASSWORD =
  process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SHOW_TEST_ACCOUNTS !== '1' ? '' : 'swim-test-2027';

export interface TestAccount {
  memberId: string;
  role: Role;
  /** Family id, instructor id, or manager id, depending on role. */
  accountId: string;
  displayName: string;
  /**
   * Brand-new accounts that go through first-time setup when they sign in.
   * Resetting the sample data makes them new again, so setup can be tried again.
   */
  firstTime?: boolean;
}

export const TEST_ACCOUNTS: TestAccount[] = [
  { memberId: '01', role: 'family', accountId: 'fam-1', displayName: 'Pat Morgan' },
  { memberId: '02', role: 'instructor', accountId: 'ins-1', displayName: 'Coach Rowan Tide' },
  { memberId: '03', role: 'manager', accountId: 'mgr-03', displayName: 'Alex Chen' },
  { memberId: '04', role: 'family', accountId: 'fam-2', displayName: 'Jordan Rivera' },
  { memberId: '05', role: 'instructor', accountId: 'ins-2', displayName: 'Coach Milo Reef' },
  { memberId: '06', role: 'family', accountId: 'fam-3', displayName: 'Casey Nguyen' },
  { memberId: '07', role: 'instructor', accountId: 'ins-6', displayName: 'Stephanie Segovia' },
  { memberId: '08', role: 'instructor', accountId: 'ins-7', displayName: 'Annie Moore' },
  { memberId: '09', role: 'family', accountId: 'fam-4', displayName: 'New Family', firstTime: true },
  { memberId: '10', role: 'instructor', accountId: 'ins-8', displayName: 'New Instructor', firstTime: true },
  { memberId: '11', role: 'manager', accountId: 'mgr-11', displayName: 'New Manager', firstTime: true },
];

/** The stand-in name a brand-new test account has before setup ("New Family"). Setup starts that box empty. */
export const isPlaceholderName = (name: string) => TEST_ACCOUNTS.some((a) => a.firstTime && a.displayName === name);
