/**
 * Test sign-ins. Fictional people only. The member ID decides the view.
 *
 * Used by both backends: the in-memory sample data, and the Supabase test
 * project (scripts/make-sample-sql.ts writes these into supabase/sample-data.sql).
 * Every test account uses TEST_PASSWORD. Real logins come later.
 */
import type { Role } from '@/types/booking';

export const TEST_PASSWORD = 'swim-test-2027';

export interface TestAccount {
  memberId: string;
  role: Role;
  /** Family id, instructor id, or manager id, depending on role. */
  accountId: string;
  displayName: string;
}

export const TEST_ACCOUNTS: TestAccount[] = [
  { memberId: '01', role: 'family', accountId: 'fam-1', displayName: 'Pat Example' },
  { memberId: '02', role: 'instructor', accountId: 'ins-1', displayName: 'Coach Rowan Tide' },
  { memberId: '03', role: 'manager', accountId: 'mgr-03', displayName: 'Sample Manager' },
  { memberId: '04', role: 'family', accountId: 'fam-2', displayName: 'Jordan Sample' },
  { memberId: '05', role: 'instructor', accountId: 'ins-2', displayName: 'Coach Milo Reef' },
  { memberId: '06', role: 'family', accountId: 'fam-3', displayName: 'Casey Demo' },
  { memberId: '07', role: 'instructor', accountId: 'ins-6', displayName: 'Stephanie Segovia' },
  { memberId: '08', role: 'instructor', accountId: 'ins-7', displayName: 'Annie Moore' },
];
