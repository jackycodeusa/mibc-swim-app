import { useState } from 'react';

import type { NavGroup } from '@/components/sidebar';
import { BACKEND, getDeletedAccounts, getLessonRecords, getMemberCharges, getNotes, getProgramSignups, getRequests, getSlots, getTrades, getVouchers } from '@/data/api';
import { useData } from '@/data/use-data';
import { signOut, useSession } from '@/features/auth/session';
import { savedSlips, slipsToWrite } from '@/features/lesson-records/slips';

/**
 * What each role sees in the sidebar, grouped. A section opens on the role's
 * home screen; a link opens its own screen. Counts show what needs attention.
 */

export type InstructorSection =
  | 'schedule'
  | 'weekly'
  | 'new-slip'
  | 'saved-slips'
  | 'submitted-slips'
  | 'voucher'
  | 'requests'
  | 'families'
  | 'trades'
  | 'feedback'
  | 'search-families'
  | 'points';

export const INSTRUCTOR_SECTIONS: { key: InstructorSection; title: string }[] = [
  { key: 'schedule', title: 'My schedule' },
  { key: 'weekly', title: 'Weekly lessons' },
  { key: 'new-slip', title: 'Create new slip' },
  { key: 'saved-slips', title: 'Saved slips' },
  { key: 'submitted-slips', title: 'Submitted slips' },
  { key: 'voucher', title: 'Turn in for pay' },
  { key: 'requests', title: 'Requests' },
  { key: 'families', title: 'Families' },
  { key: 'trades', title: 'Trading board' },
  { key: 'feedback', title: 'Feedback and notes' },
  { key: 'search-families', title: 'Search families' },
  { key: 'points', title: 'My points' },
];

export type FamilySection = 'home' | 'book' | 'instructors' | 'search-instructors' | 'swimmers' | 'past' | 'to-sign' | 'requests' | 'account' | 'feedback' | 'programs';

export const FAMILY_SECTIONS: { key: FamilySection; title: string }[] = [
  { key: 'home', title: 'Overview' },
  { key: 'book', title: 'Book a lesson' },
  { key: 'instructors', title: 'Instructors' },
  { key: 'search-instructors', title: 'Search instructors' },
  { key: 'swimmers', title: 'My swimmers' },
  { key: 'past', title: 'Previous lessons' },
  { key: 'to-sign', title: 'Lessons to sign' },
  { key: 'requests', title: 'Requests and payments' },
  { key: 'account', title: 'Member account' },
  { key: 'feedback', title: 'Praise and feedback' },
  { key: 'programs', title: 'Group programs' },
];

export type ManagerSection =
  | 'requests'
  | 'decided'
  | 'offers'
  | 'waitlist'
  | 'programs'
  | 'points'
  | 'calendar'
  | 'trades'
  | 'vouchers'
  | 'billing'
  | 'records'
  | 'staff'
  | 'members'
  | 'deleted'
  | 'feedback'
  | 'search-coaches'
  | 'search-families'
  | 'test-data';

export const MANAGER_SECTIONS: { key: ManagerSection; title: string }[] = [
  { key: 'requests', title: 'Waiting for review' },
  { key: 'decided', title: 'Decided requests' },
  { key: 'offers', title: 'Offers' },
  { key: 'waitlist', title: 'Waitlist' },
  { key: 'programs', title: 'Group programs' },
  { key: 'points', title: 'Instructor points' },
  { key: 'calendar', title: 'All lessons' },
  { key: 'trades', title: 'Instructor trades' },
  { key: 'vouchers', title: 'Instructor pay' },
  { key: 'billing', title: 'Member billing' },
  { key: 'records', title: 'All records' },
  { key: 'staff', title: 'Instructors' },
  { key: 'members', title: 'Club members' },
  { key: 'deleted', title: 'Deleted accounts' },
  { key: 'feedback', title: 'All feedback and notes' },
  { key: 'search-coaches', title: 'Search coaches' },
  { key: 'search-families', title: 'Families' },
  { key: 'test-data', title: 'Test data' },
];

export function sectionTitle<T extends string>(list: { key: T; title: string }[], key: T) {
  return list.find((s) => s.key === key)?.title ?? list[0].title;
}

const signOutItem = { key: 'sign-out', label: 'Sign out', icon: 'logout' as const, onPress: signOut, danger: true };

export function useInstructorNav(): NavGroup[] {
  const instructorId = useSession()?.accountId ?? '';
  const { data: requests } = useData(() => getRequests({ instructorId }), [instructorId]);
  const { data: slots } = useData(() => getSlots({ instructorId }), [instructorId]);
  const { data: records } = useData(() => getLessonRecords({ instructorId }), [instructorId]);
  const [now] = useState(() => new Date());
  const toWrite = requests && slots && records ? slipsToWrite(requests, slots, records, now).due.length : 0;
  const saved = records ? savedSlips(records).length : 0;
  const ready = records?.filter((x) => x.signedAt && x.instructorSignedAt && !x.disputedAt && !x.voucherId).length ?? 0;
  const pending = new Set(requests?.filter((r) => r.status === 'pending').map((r) => r.id)).size;
  const { data: trades } = useData(() => getTrades().catch(() => []));
  const onBoard = trades?.filter((t) => t.status === 'open' && t.fromInstructorId !== instructorId).length ?? 0;
  return [
    {
      title: 'Teaching',
      items: [
        { key: 'schedule', section: 'schedule', label: 'My schedule', icon: 'calendar' },
        { key: 'weekly', section: 'weekly', label: 'Weekly lessons', icon: 'repeat' },
        { key: 'slot', href: '/instructor/slot-editor', label: 'Open a time slot', icon: 'plus' },
        { key: 'trades', section: 'trades', label: 'Trading board', icon: 'swap', count: onBoard },
        { key: 'points', section: 'points', label: 'My points', icon: 'trophy' },
      ],
    },
    {
      title: 'Lesson slips',
      items: [
        { key: 'new-slip', section: 'new-slip', label: 'Create new slip', icon: 'slip-new', count: toWrite },
        { key: 'saved-slips', section: 'saved-slips', label: 'Saved slips', icon: 'slip-saved', count: saved },
        { key: 'submitted-slips', section: 'submitted-slips', label: 'Submitted slips', icon: 'slip-sent' },
        { key: 'voucher', section: 'voucher', label: 'Turn in for pay', icon: 'wallet', count: ready },
      ],
    },
    {
      title: 'Families',
      items: [
        { key: 'requests', section: 'requests', label: 'Requests', icon: 'inbox', count: pending },
        { key: 'families', section: 'families', label: 'Families', icon: 'people' },
        { key: 'feedback', section: 'feedback', label: 'Feedback and notes', icon: 'star' },
      ],
    },
    {
      title: 'Account',
      items: [{ key: 'profile', href: '/setup', label: 'Profile and availability', icon: 'person' }, signOutItem],
    },
  ];
}

export function useFamilyNav(): NavGroup[] {
  const familyId = useSession()?.accountId ?? '';
  const { data: requests } = useData(() => getRequests({ familyId }), [familyId]);
  const { data: records } = useData(() => getLessonRecords({ familyId }), [familyId]);
  const toSign = records?.filter((x) => !x.signedAt).length ?? 0;
  const waiting = requests?.filter((r) => r.status === 'pending' || r.status === 'approved').length ?? 0;
  return [
    {
      title: 'Lessons',
      items: [
        { key: 'home', section: 'home', label: 'Overview', icon: 'home' },
        { key: 'book', section: 'book', label: 'Book a lesson', icon: 'calendar' },
        { key: 'instructors', section: 'instructors', label: 'Instructors', icon: 'people' },
        { key: 'programs', section: 'programs', label: 'Group programs', icon: 'sun' },
      ],
    },
    {
      title: 'My swimmers',
      items: [
        { key: 'swimmers', section: 'swimmers', label: 'My swimmers', icon: 'swimmer' },
        { key: 'past', section: 'past', label: 'Previous lessons', icon: 'history' },
        { key: 'to-sign', section: 'to-sign', label: 'Lessons to sign', icon: 'pen', count: toSign },
      ],
    },
    {
      title: 'Requests and payments',
      items: [
        { key: 'requests', section: 'requests', label: 'My requests', icon: 'inbox', count: waiting },
        { key: 'account', section: 'account', label: 'Member account', icon: 'receipt' },
        { key: 'feedback', section: 'feedback', label: 'Praise and feedback', icon: 'star' },
      ],
    },
    {
      title: 'Account',
      items: [{ key: 'profile', href: '/setup', label: 'Edit family and swimmers', icon: 'person' }, signOutItem],
    },
  ];
}

export function useManagerNav(): NavGroup[] {
  const { data: requests } = useData(() => getRequests());
  const { data: vouchers } = useData(() => getVouchers());
  const pending = requests?.filter((r) => r.status === 'pending').length ?? 0;
  const turnedIn = vouchers?.filter((v) => v.status === 'turned-in').length ?? 0;
  const { data: trades } = useData(() => getTrades().catch(() => []));
  const { data: charges } = useData(() => getMemberCharges().catch(() => []));
  const { data: notes } = useData(() => getNotes().catch(() => []));
  // Older databases without supabase/launch.sql have no deleted-accounts list yet.
  const { data: deleted } = useData(() => getDeletedAccounts().catch(() => []));
  const { data: programSignups } = useData(() => getProgramSignups().catch(() => []));
  const programsToApprove = programSignups?.filter((s) => s.status === 'pending').length ?? 0;
  const restorable = deleted?.filter((d) => !d.restoredAt && !d.problem).length ?? 0;
  const claimed = trades?.filter((t) => t.status === 'claimed').length ?? 0;
  const toBill = new Set(charges?.filter((c) => c.status === 'pending').map((c) => c.memberId)).size;
  const [weekAgo] = useState(() => new Date(Date.now() - 7 * 86_400_000).toISOString());
  const newFeedback = notes?.filter((n) => (n.kind === 'feedback' || n.kind === 'family-note') && n.createdAt > weekAgo).length ?? 0;
  return [
    {
      title: 'Requests',
      items: [
        { key: 'requests', section: 'requests', label: 'Waiting for review', icon: 'inbox', count: pending },
        { key: 'decided', section: 'decided', label: 'Decided requests', icon: 'check' },
      ],
    },
    {
      title: 'Scheduling',
      items: [
        { key: 'calendar', section: 'calendar', label: 'All lessons', icon: 'calendar' },
        { key: 'waitlist', section: 'waitlist', label: 'Waitlist', icon: 'list' },
        { key: 'offers', section: 'offers', label: 'Offers', icon: 'gift' },
        { key: 'programs', section: 'programs', label: 'Group programs', icon: 'sun', count: programsToApprove },
        { key: 'trades', section: 'trades', label: 'Instructor trades', icon: 'swap', count: claimed },
      ],
    },
    {
      title: 'Records and pay',
      items: [
        { key: 'vouchers', section: 'vouchers', label: 'Instructor pay', icon: 'wallet', count: turnedIn },
        { key: 'billing', section: 'billing', label: 'Member billing', icon: 'receipt', count: toBill },
        { key: 'records', section: 'records', label: 'All records', icon: 'chart' },
        { key: 'feedback', section: 'feedback', label: 'All feedback and notes', icon: 'star', count: newFeedback },
      ],
    },
    {
      title: 'Staff and settings',
      items: [
        { key: 'staff', section: 'staff', label: 'Instructors', icon: 'people' },
        { key: 'search-families', section: 'search-families', label: 'Families', icon: 'search' },
        { key: 'members', section: 'members', label: 'Club members', icon: 'id-card' },
        { key: 'deleted', section: 'deleted', label: 'Deleted accounts', icon: 'history', count: restorable },
        { key: 'points', section: 'points', label: 'Instructor points', icon: 'trophy' },
        // Resetting only makes sense for the in-memory sample data.
        ...(BACKEND === 'sample' ? [{ key: 'test-data', section: 'test-data' as const, label: 'Test data', icon: 'gear' as const }] : []),
      ],
    },
    {
      title: 'Account',
      items: [{ key: 'profile', href: '/setup', label: 'Edit my profile', icon: 'person' }, signOutItem],
    },
  ];
}
