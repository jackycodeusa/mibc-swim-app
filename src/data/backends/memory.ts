/**
 * In-memory backend with the fictional sample data. Used when no Supabase
 * project is set in .env. Reloading the app resets everything.
 *
 * It follows the same rules as the database (supabase/schema.sql) so screens
 * behave the same on both: no overlapping slots, one live request per slot,
 * a reason for every denial, and checkout only after approval.
 */
import { addDaysTo, capacity, firstClash, lessonsAhead, MAX_SERIES_WEEKS, occurrences, shortDay } from '@/features/scheduling/series';
import { isEligible, matchLevel } from '@/features/scheduling/matching';
import { checkAvailability, sortWindows } from '@/features/availability/availability';
import { CODE_MINUTES, CODE_TRIES, looksLikeEmail, NO_RESET_EMAIL, normalizeEmail } from '@/features/auth/email';
import { describeChargeLesson, billingMonthOf } from '@/features/payments/member-billing';
import { lessonStarted, pacificNow } from '@/features/calendar/dates';
import { checkMove, fitsPoolHours, POOL_CLOSE, POOL_OPEN, twelveHour } from '@/features/instructor/slot-form';
import { bookedSince } from '@/features/lesson-records/slips';
import { freeCancelAfter } from '@/features/calendar/cancel-rules';
import { checkPhone, checkSwimmerAge, NAME_MAX, PRONOUNS_MAX, YEARS_MAX } from '@/features/setup/checks';
import { checkProgram, programAgeProblem } from '@/features/programs/checks';
import { checkPointEntry } from '@/features/points/checks';
import { cleanRules, DEFAULT_RULES } from '@/features/waitlist/rules';
import {
  lessonPriceCents,
  type AppNotification,
  type ClubMember,
  type GroupProgram,
  type MembershipRule,
  type PointEntry,
  type ProgramSignup,
  type MemberCharge,
  type Family,
  type Instructor,
  type Note,
  type ShiftTrade,
  type LessonRecord,
  type ManagerProfile,
  type Offer,
  type Request,
  type RequestStatus,
  type Role,
  type Slot,
  type Swimmer,
  type Voucher,
} from '@/types/booking';

import { UNSIGNED_AFTER_MS, type DataBackend, type DeletedAccount, type RestoreResult, type SignedInAccount } from '../api-types';
import {
  calendarPage,
  clubMemberSearch,
  decidedRequests,
  familiesFree,
  familySearch,
  managerCounts,
  openTimes,
  requestInList,
  slotInList,
} from '../queries';
import { sampleSignIn } from '../remember';
import {
  sampleClubMembers,
  samplePoints,
  samplePrograms,
  sampleWaitlist,
  sampleFamilies,
  sampleInstructors,
  sampleRequests,
  sampleSlots,
  sampleSwimmers,
} from '../sample-data';
import { TEST_ACCOUNTS, TEST_PASSWORD } from '../test-accounts';

const LIVE: RequestStatus[] = ['pending', 'approved', 'confirmed'];

/** Same words as require_confirmed_membership() in supabase/launch.sql. */
const MEMBERSHIP_WAITING = 'The club is confirming your membership. You can book once a manager approves it.';

/** A deleted account can be restored for this many days (as in supabase/launch.sql). */
const RESTORE_DAYS = 30;

/** What deleting an account removed, so a manager can put it back. */
interface DeletedSnapshot {
  login: SignedInAccount & { memberId: string; password: string; firstTime?: boolean };
  family?: Family;
  swimmers?: Swimmer[];
  instructor?: Instructor;
  manager?: ManagerProfile;
  photo?: string;
  notes: Note[];
  notifications: AppNotification[];
  requests: { id: string; status: RequestStatus }[];
  signups: { id: string; status: ProgramSignup['status'] }[];
  slips: { id: string; signedName: string }[];
  slots: string[];
}

/**
 * One paid lesson that already happened: Ellie with Coach Rowan Tide, 3 days
 * before today (Pacific) at 3 PM. The rest of the sample data is in January
 * 2027, and a slip can only be filled once a lesson has started, so without
 * this the slip, sign, voucher and approve screens would have nothing to show.
 * Worked out each time the sample data loads. supabase/sample-data.sql
 * (scripts/make-sample-sql.ts) inserts the same lesson, worked out in SQL.
 */
function pastLesson(): { slot: Slot; request: Request } {
  const [y, m, d] = pacificNow().slice(0, 10).split('-').map(Number);
  const day = (offset: number) => new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
  const booked = `${day(-10)}T12:00:00`;
  return {
    slot: {
      id: 'slot-past',
      instructorId: 'ins-1',
      start: `${day(-3)}T15:00:00`,
      lengthMinutes: 30,
      bookingType: 'one-time',
      status: 'confirmed',
      note: 'Already happened: fill out the slip',
      createdAt: booked,
    },
    request: {
      id: 'req-past',
      familyId: 'fam-1',
      swimmerId: 'sw-1',
      slotId: 'slot-past',
      instructorId: 'ins-1',
      path: 'assigned-back-to-back',
      bookingType: 'one-time',
      lengthMinutes: 30,
      status: 'confirmed',
      paidAt: booked,
      paymentRef: 'sample',
      paymentMethod: 'sample',
      amountCents: 4000,
      createdAt: booked,
      updatedAt: booked,
    },
  };
}

function freshData() {
  const past = pastLesson();
  return {
    instructors: structuredClone(sampleInstructors),
    families: structuredClone(sampleFamilies),
    swimmers: structuredClone(sampleSwimmers),
    slots: [past.slot, ...structuredClone(sampleSlots)],
    requests: [past.request, ...structuredClone(sampleRequests)],
    lessonRecords: [] as LessonRecord[],
    vouchers: [] as Voucher[],
    offers: [] as Offer[],
    charges: [] as MemberCharge[],
    trades: [] as ShiftTrade[],
    notifications: [] as AppNotification[],
    notes: [] as Note[],
    waitlist: structuredClone(sampleWaitlist),
    programs: structuredClone(samplePrograms),
    programSignups: [] as ProgramSignup[],
    points: structuredClone(samplePoints),
    clubMembers: sampleClubMembers.map(
      (m): ClubMember => ({ ...m, registered: sampleFamilies.some((f) => f.memberId === m.memberId), addedAt: '2026-12-01T00:00:00Z' }),
    ),
  };
}


export function createMemoryBackend(notify: () => void): DataBackend {
  let db = freshData();
  /** The club's waitlist rules. Kept when the sample data is reset, like the member list. */
  let rules: MembershipRule[] = structuredClone(DEFAULT_RULES);
  /** Profile pictures by account id. Kept when the sample data is reset. */
  const photos: Record<string, string> = {};
  let me: (SignedInAccount & { memberId: string }) | null = null;
  const logins: (SignedInAccount & { memberId: string; password: string; firstTime?: boolean })[] = TEST_ACCOUNTS.map((a) => ({
    ...a,
    password: TEST_PASSWORD,
    needsSetup: !!a.firstTime,
  }));
  // The ready-made sample families and staff already confirmed their email, so editing their profile needs no new code.
  const staffEmails: Record<string, string> = {
    '02': 'rowan.tide@example.com',
    '03': 'alex.chen@example.com',
    '05': 'milo.reef@example.com',
  };
  for (const l of logins) {
    const family = !l.needsSetup && l.role === 'family' ? db.families.find((f) => f.id === l.accountId) : undefined;
    const email = family?.email || staffEmails[l.memberId];
    if (email) Object.assign(l, { email: normalizeEmail(email), emailVerified: true });
  }
  /** Managers' own profiles, by account id (mgr-03). Filled in on first sign-in. */
  const managers: Record<string, ManagerProfile> = {};
  /** Emailed codes waiting to be checked, by account id. Sample data never sends real email. */
  const codes: Record<string, { email: string; code: string; expires: number; tries: number }> = {};

  /** Accounts deleted in the last 30 days, newest first, with what's needed to restore them. Kept when the sample data is reset. */
  const deleted: { info: DeletedAccount; snapshot: DeletedSnapshot }[] = [];

  /** Erase copies whose 30 days are over (same as purge_deleted_accounts() in supabase/launch.sql). */
  function purgeDeleted() {
    const cutoff = new Date().toISOString();
    for (let i = deleted.length - 1; i >= 0; i -= 1) if (deleted[i].info.restoreUntil < cutoff) deleted.splice(i, 1);
  }

  /** Why a deleted account can't be restored right now, or undefined. Same as deleted_account_problem(). */
  function restoreProblem(d: { info: DeletedAccount; snapshot: DeletedSnapshot }) {
    if (d.info.restoredAt) return 'Already restored.';
    if (d.info.role === 'family') {
      const club = d.snapshot.family?.memberId ?? d.info.memberId;
      const numbers = [d.info.memberId, club].map((m) => m.toUpperCase());
      if (
        logins.some((l) => numbers.includes(l.memberId.toUpperCase())) ||
        db.families.some((f) => f.id !== d.info.accountId && numbers.includes(f.memberId.toUpperCase()))
      ) {
        return `Membership number ${club} signed up again as a new account. Restore isn’t possible while that account exists.`;
      }
      if (!db.families.some((f) => f.id === d.info.accountId)) {
        return 'The family’s records were removed when the test data was reset, so there’s nothing to restore.';
      }
    }
    if (d.info.role === 'instructor' && !db.instructors.some((i) => i.id === d.info.accountId)) {
      return 'The instructor’s record was removed, so there’s nothing to restore.';
    }
    return undefined;
  }

  let idCounter = 100;
  const newId = (prefix: string) => `${prefix}-${(idCounter += 1)}`;
  const now = () => new Date().toISOString();

  /** Simulate a network round trip so screens handle loading states. */
  const reply = <T>(value: T, ms = 150): Promise<T> =>
    new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), ms));

  /**
   * Delete one account (same as delete_account_of() in supabase/launch.sql):
   * keep a copy for 30 days so a manager can restore it, then take the
   * person's details out of the app. Used by deleteMyAccount and removeFamily.
   */
  function deleteAccount(who: { role: Role; accountId: string; memberId: string; displayName: string }) {
    const id = who.accountId;
    const login = logins.find((l) => l.accountId === id);
    // Same as delete_my_account() in supabase/launch.sql: keep a copy for 30 days so a manager can restore it.
    const family = db.families.find((f) => f.id === id);
    const snapshot: DeletedSnapshot = {
      login: structuredClone(login ?? { ...who, password: '' }),
      photo: photos[id],
      manager: managers[id] && structuredClone(managers[id]),
      notifications: structuredClone(db.notifications.filter((n) => n.accountId === id)),
      notes: structuredClone(
        db.notes.filter(
          (n) =>
            (n.authorId === id && (n.kind === 'praise' || n.kind === 'feedback')) ||
            (who.role === 'family' && (n.kind === 'family-note' || n.kind === 'swimmer-note') && n.familyId === id),
        ),
      ),
      requests: [],
      signups: [],
      slips: [],
      slots: [],
    };
    if (who.role === 'family') {
      snapshot.family = structuredClone(family);
      snapshot.swimmers = structuredClone(db.swimmers.filter((s) => s.familyId === id));
      // A booked lesson with dates still ahead is cancelled like cancel_slot does (future
      // charges come off, managers get "Refund needed"); lessons already taught stay as records.
      // A restore doesn't bring these back.
      for (const r of db.requests) {
        if (r.familyId !== id || r.status !== 'confirmed') continue;
        const slot = db.slots.find((s) => s.id === r.slotId);
        if (!slot || !hasDatesAhead(slot)) continue;
        Object.assign(r, { status: 'cancelled', cancelledAt: now(), updatedAt: now() });
        afterBookingCancelled(r, slot, false);
        refreshSlot(r.slotId);
      }
      for (const r of db.requests) {
        if (r.familyId !== id || (r.status !== 'pending' && r.status !== 'approved')) continue;
        snapshot.requests.push({ id: r.id, status: r.status });
        r.status = 'cancelled';
        r.updatedAt = now();
        refreshSlot(r.slotId);
      }
      const freed = new Set<string>();
      for (const p of db.programSignups) {
        if (p.familyId !== id || p.status === 'cancelled' || p.status === 'declined') continue;
        snapshot.signups.push({ id: p.id, status: p.status });
        setSignupStatus(p, 'cancelled');
        freed.add(p.programId);
      }
      for (const programId of freed) moveWaitlistUp(programId);
      for (const x of db.lessonRecords) {
        if (x.familyId !== id || !x.signedName) continue;
        snapshot.slips.push({ id: x.id, signedName: x.signedName });
        x.signedName = 'Deleted account';
      }
      for (const s of db.swimmers) {
        if (s.familyId !== id) continue;
        Object.assign(s, { name: 'Deleted swimmer', pronouns: undefined, photoUrl: undefined, experience: '', goals: '', notes: '', assignedInstructorId: undefined, onWaitlist: false });
      }
      if (family) Object.assign(family, { memberId: `deleted-${family.id}`, guardianName: 'Deleted account', email: '', phone: '', photoUrl: undefined, preferredTimes: [], preferredInstructorGender: undefined });
    } else if (who.role === 'instructor') {
      const i = db.instructors.find((x) => x.id === id);
      snapshot.instructor = structuredClone(i);
      if (i) Object.assign(i, { active: false, bio: '', photoUrl: undefined, age: undefined });
      // Same as delete_my_account in supabase/launch.sql: open times close (with any request
      // in a half-booked semi-private time), and nothing stays on the trading board.
      // Booked requests in them are cancelled like cancel_slot (charges off, families told,
      // refund notice); a paid one isn't brought back by a restore.
      for (const slot of db.slots) {
        if (slot.instructorId !== id || slot.status !== 'open') continue;
        snapshot.slots.push(slot.id);
        for (const r of liveOn(slot.id)) {
          if (r.status === 'pending' || r.status === 'approved') snapshot.requests.push({ id: r.id, status: r.status });
        }
        cancelSlotNow(slot);
      }
      for (const t of db.trades) {
        if (t.fromInstructorId === id && (t.status === 'open' || t.status === 'claimed')) t.status = 'withdrawn';
        else if (t.takenByInstructorId === id && t.status === 'claimed') reopenTrade(t);
      }
      if (db.slots.some((x) => x.instructorId === id && (x.status === 'pending' || x.status === 'confirmed'))) {
        pushNotification('managers', 'Instructor account deleted', `${i?.name ?? 'An instructor'} deleted their account. Their booked lessons need a new instructor (Instructor trades or All lessons).`, 'trade');
      }
    } else {
      delete managers[id];
    }
    const gone = new Set(snapshot.notes.map((n) => n.id));
    db.notes = db.notes.filter((n) => !gone.has(n.id));
    db.notifications = db.notifications.filter((n) => n.accountId !== id);
    delete photos[id];
    const at = logins.findIndex((l) => l.accountId === id);
    if (at >= 0) logins.splice(at, 1);
    const when = new Date();
    deleted.unshift({
      info: {
        id: newId('del'),
        role: who.role,
        memberId: who.memberId,
        accountId: id,
        displayName: login?.displayName ?? who.displayName,
        email: family?.email || snapshot.manager?.email || login?.email || undefined,
        swimmers: snapshot.swimmers?.map((s) => s.name),
        cancelledRequests: snapshot.requests.length,
        cancelledSlots: snapshot.slots.length,
        deletedAt: when.toISOString(),
        restoreUntil: new Date(when.getTime() + RESTORE_DAYS * 86_400_000).toISOString(),
      },
      snapshot,
    });
  }

  function requireRole(...roles: Role[]) {
    if (!me) throw new Error('Please sign in first.');
    if (!roles.includes(me.role)) throw new Error(`Your account (${me.role}) is not allowed to do that.`);
    return me;
  }

  /**
   * A family that signed up in the app books once a manager confirms the
   * membership (the database checks this on the rows: launch.sql section 6).
   * Managers can still book for the family.
   */
  function requireConfirmedMembership(familyId: string) {
    if (me?.role !== 'family') return;
    if (db.families.find((f) => f.id === familyId)?.membershipConfirmed === false) {
      throw new Error(MEMBERSHIP_WAITING);
    }
  }

  /** Same rules as check_new_password() in supabase/launch.sql. */
  function checkNewPassword(password: string) {
    if (password.length < 8) throw new Error('The password needs at least 8 characters.');
    if (new TextEncoder().encode(password).length > 72) throw new Error('The password can be at most 72 characters.');
  }

  /** The next free two-digit member ID for staff (06, 07, ...). */
  const nextStaffNumber = () => String(Math.max(...logins.map((l) => Number(l.memberId) || 0)) + 1).padStart(2, '0');

  function findRequest(id: string) {
    const r = db.requests.find((x) => x.id === id);
    if (!r) throw new Error(`Request ${id} not found`);
    return r;
  }

  function setStatus(r: Request, status: RequestStatus, denialReason?: string) {
    r.status = status;
    r.denialReason = denialReason;
    r.updatedAt = now();
    r.cancelledAt = undefined;
    if (status === 'confirmed') {
      r.paidAt = now();
      r.paymentRef ??= me?.role === 'manager' ? 'manager' : 'sample';
      r.paymentMethod ??= me?.role === 'manager' ? 'desk' : 'sample';
    }
    if (status === 'approved' || status === 'denied') notifyRequestDecision(r);
    refreshSlot(r.slotId);
    notify();
    return reply(r);
  }

  const liveOn = (slotId: string) => db.requests.filter((r) => r.slotId === slotId && LIVE.includes(r.status));

  /**
   * A slot is open while it has room (a semi-private slot holds two swimmers),
   * pending while a full slot waits for review or payment, and confirmed once
   * everyone in it has paid. Same rule as public.refresh_slot_status().
   */
  function refreshSlot(slotId?: string) {
    const slot = slotId ? db.slots.find((s) => s.id === slotId) : undefined;
    if (!slot || slot.status === 'cancelled') return;
    const live = liveOn(slot.id);
    if (live.length < capacity(slot)) slot.status = 'open';
    else slot.status = live.every((r) => r.status === 'confirmed') ? 'confirmed' : 'pending';
  }

  /** Throws if the swimmer already has a lesson on any date of this slot. */
  function checkSwimmerFree(swimmerId: string, slot: Slot, ignoreSlotId?: string) {
    for (const r of db.requests) {
      if (r.swimmerId !== swimmerId || !LIVE.includes(r.status) || r.slotId === ignoreSlotId) continue;
      const other = db.slots.find((s) => s.id === r.slotId);
      const clash = other && other.id !== slot.id ? firstClash(slot, other) : undefined;
      if (clash) throw new Error(`This swimmer already has a lesson then (${shortDay(clash.start)}).`);
    }
  }

  /** Throws if the slot overlaps another live slot of the same instructor on any date. */
  function checkInstructorFree(slot: Pick<Slot, 'instructorId' | 'start' | 'lengthMinutes' | 'bookingType' | 'recurrence'>, ignoreSlotId?: string) {
    for (const other of db.slots) {
      if (other.instructorId !== slot.instructorId || other.status === 'cancelled' || other.id === ignoreSlotId) continue;
      const clash = firstClash(slot, other);
      if (clash) throw new Error(`That time overlaps another slot for this instructor on ${shortDay(clash.start)}.`);
    }
  }

  /** Tell the family a manager approved or denied their request (same text as the database trigger). */
  function notifyRequestDecision(r: Request) {
    const swimmer = db.swimmers.find((x) => x.id === r.swimmerId)?.name ?? 'your swimmer';
    const slot = db.slots.find((x) => x.id === r.slotId);
    const when = slot ? ` on ${shortDay(slot.start)}` : '';
    pushNotification(
      r.familyId,
      r.status === 'approved' ? `Approved: ${swimmer}’s lesson${when}` : `Not approved: ${swimmer}’s lesson${when}`,
      r.status === 'approved'
        ? 'A manager approved it. Book it from My requests to charge it to your member account.'
        : `Reason: ${r.denialReason ?? ''}`,
      'request',
    );
  }

  /** Spots taken or held for approval in a group program. */
  function spotsHeld(programId: string) {
    return db.programSignups.filter((x) => x.programId === programId && (x.status === 'enrolled' || x.status === 'pending')).length;
  }

  /** A group program's waitlist, first in line first. */
  function waitlistOf(programId: string) {
    return db.programSignups.filter((x) => x.programId === programId && x.status === 'waitlisted').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  /** While a group program has a free spot, the first waitlisted swimmer moves up to wait for a manager's approval (same as the database). */
  function moveWaitlistUp(programId: string) {
    const program = db.programs.find((p) => p.id === programId);
    if (!program) return;
    while (spotsHeld(programId) < program.capacity) {
      const next = waitlistOf(programId)[0];
      if (!next) return;
      next.status = 'pending';
      const swimmer = db.swimmers.find((x) => x.id === next.swimmerId)?.name ?? 'Your swimmer';
      pushNotification(next.familyId, `A spot opened in ${program.name}`, `${swimmer} is off the waitlist and waiting for a manager to approve the spot.`, 'request');
      pushNotification('managers', 'Group program signup to approve', `A spot opened in ${program.name}. ${swimmer} was next on the waitlist. Approve it under Group programs.`, 'request');
    }
  }

  /**
   * Change a program signup, and bill it (same as bill_program_signup() in
   * supabase/launch.sql): one charge once a manager approves it, on the
   * statement for the month the program starts. Leaving before the first day
   * takes it off; after that it stays.
   */
  function setSignupStatus(s: ProgramSignup, status: ProgramSignup['status']) {
    const was = s.status;
    s.status = status;
    if (status === was) return;
    const program = db.programs.find((p) => p.id === s.programId);
    if (!program) return;
    const who = db.swimmers.find((x) => x.id === s.swimmerId)?.name;
    const today = pacificNow().slice(0, 10);
    const charged = () => db.charges.some((c) => c.requestId === s.id);
    if (status === 'enrolled') {
      if (!program.priceCents || charged()) return;
      db.charges.push({
        id: newId('chg'),
        familyId: s.familyId,
        memberId: db.families.find((f) => f.id === s.familyId)?.memberId ?? '',
        requestId: s.id,
        amountCents: program.priceCents,
        description: [who, program.name].filter(Boolean).join(', '),
        billingMonth: (program.startsOn > today ? program.startsOn : today).slice(0, 7),
        status: 'pending',
        createdAt: now(),
      });
    } else if (was === 'enrolled' && program.startsOn > today) {
      db.charges = db.charges.filter((c) => !(c.requestId === s.id && c.status === 'pending'));
      if (charged()) {
        pushNotification(
          'managers',
          'Refund needed',
          `${who ?? 'A swimmer'} left ${program.name} before it started (signup ${s.id}), but it was already billed to the member account.`,
          'payment',
        );
      }
    }
  }

  function pushNotification(accountId: string, title: string, body: string, kind: AppNotification['kind']) {
    db.notifications.push({ id: newId('ntf'), accountId, title, body, kind, createdAt: now() });
  }

  /** Name shown for an account id (fam-1, ins-1, mgr-03). */
  function accountName(accountId: string) {
    return (
      db.families.find((f) => f.id === accountId)?.guardianName ??
      db.instructors.find((i) => i.id === accountId)?.name ??
      managers[accountId]?.name ??
      logins.find((l) => l.accountId === accountId)?.displayName ??
      'Someone'
    );
  }

  function findTrade(id: string) {
    const t = db.trades.find((x) => x.id === id);
    if (!t) throw new Error('That trade was not found.');
    return t;
  }

  /** Throws if any of the instructor's other slots overlaps this one (ignoring the ones being traded). */
  function checkFreeFor(instructorId: string, slot: Slot, ignore: string[]) {
    for (const other of db.slots) {
      if (other.instructorId !== instructorId || other.status === 'cancelled' || ignore.includes(other.id)) continue;
      const clash = firstClash(slot, other);
      if (clash) {
        throw new Error(`${accountName(instructorId)} already teaches then (${shortDay(clash.start)}).`);
      }
    }
  }

  /** A request with no time yet (an "any instructor" request nobody picked up) can't be approved or paid for. */
  function requireTime(r: Request, what: string) {
    if (!r.slotId) {
      throw new Error(`This request has no instructor and time yet, so it can’t be ${what}. An instructor picks it up first, or a manager sends the family an offer.`);
    }
  }

  /** Marks instructors whose account still has first-time setup to do. */
  function withSetupStatus(i: Instructor): Instructor {
    return { ...i, setupPending: logins.some((l) => l.accountId === i.id && l.needsSetup) };
  }

  function findOffer(id: string) {
    const o = db.offers.find((x) => x.id === id);
    if (!o) throw new Error(`Offer ${id} not found`);
    return o;
  }

  /** Does the slot have a lesson date still ahead? Same as lesson_dates_left() > 0. */
  const hasDatesAhead = (slot: Slot) => lessonsAhead(slot).length > 0;

  /** A claimed trade goes back on the board for someone else. */
  const reopenTrade = (t: ShiftTrade) =>
    Object.assign(t, { status: 'open', takenByInstructorId: undefined, swapSlotId: undefined, claimedAt: undefined });

  /** How a booked request was paid, for a manager's refund notice (same text as the database). */
  const paidHow = (r: Request, billed: number) =>
    billed > 0 ? 'billed to the member account' : r.paymentMethod === 'card' ? `paid by card (${r.paymentRef ?? ''})` : 'paid at the front desk';

  /**
   * What cancelling one booked request does (same as after_booking_cancelled() in
   * supabase/launch.sql): dates still ahead come off the member account, the family
   * is told (unless they're the one leaving), and managers get "Refund needed" when
   * money already came in. `r` is already cancelled.
   */
  function afterBookingCancelled(r: Request, slot: Slot, tellFamily = true) {
    const today = pacificNow();
    const ahead = (c: MemberCharge) => c.requestId === r.id && (!c.lessonAt || c.lessonAt > today);
    const before = db.charges.length;
    db.charges = db.charges.filter((c) => !(ahead(c) && c.status === 'pending'));
    const removed = before - db.charges.length;
    const billed = db.charges.filter((c) => ahead(c) && c.status === 'billed').length;
    const who = db.swimmers.find((s) => s.id === r.swimmerId)?.name;
    if (tellFamily) {
      pushNotification(
        r.familyId,
        `Cancelled: ${who ?? 'your swimmer'}’s lesson on ${shortDay(slot.start)}`,
        !r.paidAt
          ? 'This time is no longer available. You can request another one.'
          : `The club cancelled this lesson. ${removed > 0 ? 'Dates that hadn’t happened yet were taken off your member account. ' : ''}Contact the club with any questions.`,
        'request',
      );
    }
    if (r.paidAt && (billed > 0 || r.paymentMethod === 'card' || r.paymentMethod === 'desk')) {
      pushNotification(
        'managers',
        'Refund needed',
        `A booked lesson for ${who ?? 'a swimmer'} (request ${r.id}) was cancelled after it was ${paidHow(r, billed)}. Refund the dates that won’t happen.`,
        'payment',
      );
    }
  }

  /** Cancel a slot and everything booked in it (same as cancel_slot_now()). */
  function cancelSlotNow(slot: Slot) {
    for (const r of liveOn(slot.id)) {
      Object.assign(r, { status: 'cancelled', cancelledAt: r.status === 'confirmed' ? now() : undefined, updatedAt: now() });
      afterBookingCancelled(r, slot);
    }
    slot.status = 'cancelled';
    // A cancelled lesson can't be traded, or be the time offered in a swap (that trade goes back on the board).
    for (const t of db.trades) {
      if (t.slotId === slot.id && (t.status === 'open' || t.status === 'claimed')) t.status = 'withdrawn';
      else if (t.swapSlotId === slot.id && t.status === 'claimed') reopenTrade(t);
    }
  }

  /**
   * Who had a slot on a given date (same as lesson_instructor_at()): an approved
   * trade moves the whole slot, but not the weeks before it.
   */
  function lessonInstructorAt(slot: Slot, at: string) {
    const trade = db.trades
      .filter((t) => t.status === 'approved' && t.decidedAt && (t.slotId === slot.id || t.swapSlotId === slot.id))
      .filter((t) => pacificNow(new Date(t.decidedAt!)) > at)
      .sort((a, b) => a.decidedAt!.localeCompare(b.decidedAt!))[0];
    if (!trade) return slot.instructorId;
    return trade.slotId === slot.id ? trade.fromInstructorId : trade.takenByInstructorId;
  }

  const backend: DataBackend = {
    async signIn(memberId, password) {
      // Member IDs aren't case-sensitive (Supabase lower-cases them into the sign-in email).
      const login = logins.find((l) => l.memberId.toUpperCase() === memberId.trim().toUpperCase());
      if (!login || login.password !== password) return reply(undefined);
      const { memberId: id, role, accountId, displayName, needsSetup, email, emailVerified } = login;
      me = { memberId: id, role, accountId, displayName, needsSetup, email, emailVerified };
      sampleSignIn.set(id);
      return reply({ role, accountId, displayName, needsSetup, email, emailVerified, memberId: id });
    },

    async sendEmailCode(email) {
      const who = requireRole('family', 'instructor', 'manager');
      if (!looksLikeEmail(email)) throw new Error('That email doesn’t look right.');
      const code = String(Math.floor(100000 + Math.random() * 900000));
      codes[who.accountId] = { email: normalizeEmail(email), code, expires: Date.now() + CODE_MINUTES * 60_000, tries: 0 };
      return reply({ sent: false, testCode: code });
    },

    async verifyEmailCode(email, code) {
      const who = requireRole('family', 'instructor', 'manager');
      const pending = codes[who.accountId];
      if (!pending || pending.email !== normalizeEmail(email) || Date.now() > pending.expires) {
        throw new Error('That code has expired. Send a new one.');
      }
      if (pending.tries >= CODE_TRIES) throw new Error('Too many wrong tries. Send a new code.');
      if (pending.code !== code.trim()) {
        pending.tries += 1;
        throw new Error('That code isn’t right. Check the email and try again.');
      }
      delete codes[who.accountId];
      const login = logins.find((l) => l.accountId === who.accountId);
      if (login) Object.assign(login, { email: pending.email, emailVerified: true });
      me = { ...who, email: pending.email, emailVerified: true };
      const { memberId: _m, ...account } = me;
      return reply(account);
    },

    async completeSetup(input) {
      const who = requireRole('family', 'instructor', 'manager');
      if (input.role !== who.role) throw new Error('That setup is for a different kind of account.');
      const login = logins.find((l) => l.accountId === who.accountId);
      let displayName = who.displayName;
      if (!who.emailVerified || !who.email || who.email !== normalizeEmail(input.email)) {
        throw new Error('Verify your email with the code we send you first.');
      }

      if (input.role === 'family') {
        const family = db.families.find((f) => f.id === who.accountId);
        if (!family) throw new Error('Your family record is missing. Ask a manager to check your account.');
        if (!input.guardianName.trim()) throw new Error('Enter the parent or guardian’s name.');
        if (input.guardianName.trim().length > NAME_MAX) throw new Error(`Keep the name under ${NAME_MAX} characters.`);
        if (!input.swimmers.length) throw new Error('Add at least one swimmer.');
        if (!input.preferredTimes.length) throw new Error('Add at least one day and time that works for lessons.');
        const timesProblem = checkAvailability(input.preferredTimes);
        if (timesProblem) throw new Error(timesProblem);
        const phoneProblem = checkPhone(input.phone, true);
        if (phoneProblem) throw new Error(phoneProblem);
        for (const sw of input.swimmers) {
          if (!sw.name.trim()) throw new Error('Every swimmer needs a name.');
          if (sw.name.trim().length > NAME_MAX) throw new Error(`Keep each swimmer’s name under ${NAME_MAX} characters.`);
          const ageProblem = checkSwimmerAge(sw.age, sw.name.trim());
          if (ageProblem) throw new Error(ageProblem);
        }
        // The membership number comes from the club's list at sign-up. Lessons are billed to it, so setup never
        // changes it (input.memberId is ignored, as in complete_setup in schema.sql).
        Object.assign(family, {
          guardianName: input.guardianName.trim(),
          email: normalizeEmail(input.email),
          phone: input.phone.trim(),
          preferredTimes: sortWindows(input.preferredTimes),
        });
        for (const sw of input.swimmers) {
          const fields = {
            name: sw.name.trim(),
            pronouns: sw.pronouns?.trim() || undefined,
            age: sw.age,
            parentEstimatedLevel: sw.parentEstimatedLevel,
            experience: sw.experience.trim(),
            goals: sw.goals.trim(),
            notes: sw.notes.trim(),
          };
          const existing = sw.id ? db.swimmers.find((x) => x.id === sw.id && x.familyId === family.id) : undefined;
          if (existing) Object.assign(existing, fields);
          else {
            // New swimmers start on the waitlist until a manager matches them with an instructor.
            const id = newId('sw');
            db.swimmers.push({ id, familyId: family.id, onWaitlist: true, ...fields });
            family.swimmerIds.push(id);
          }
        }
        displayName = family.guardianName;
      } else if (input.role === 'instructor') {
        const ins = db.instructors.find((i) => i.id === who.accountId);
        if (!ins) throw new Error('Your instructor record is missing. Ask a manager to check your account.');
        if (!input.name.trim()) throw new Error('Enter your name.');
        if (input.name.trim().length > NAME_MAX) throw new Error(`Keep the name under ${NAME_MAX} characters.`);
        const years = input.yearsExperience;
        if (!Number.isInteger(years) || years < 0 || years > YEARS_MAX) throw new Error(`Years teaching has to be a number from 0 to ${YEARS_MAX}.`);
        if (!input.levelsTaught.length) throw new Error('Pick at least one level you teach.');
        if (input.preferredAges.min > input.preferredAges.max) throw new Error('The youngest age has to be at most the oldest.');
        const problem = checkAvailability(input.availability);
        if (problem) throw new Error(problem);
        Object.assign(ins, {
          name: input.name.trim(),
          gender: input.gender,
          yearsExperience: input.yearsExperience,
          bio: input.bio.trim(),
          preferredAges: input.preferredAges,
          levelsTaught: input.levelsTaught,
          availability: sortWindows(input.availability),
        });
        displayName = ins.name;
      } else {
        if (!input.name.trim()) throw new Error('Enter your name.');
        if (input.name.trim().length > NAME_MAX) throw new Error(`Keep the name under ${NAME_MAX} characters.`);
        const phoneProblem = checkPhone(input.phone);
        if (phoneProblem) throw new Error(phoneProblem);
        const problem = input.teaches ? checkAvailability(input.availability) : undefined;
        if (problem) throw new Error(problem);
        managers[who.accountId] = {
          id: who.accountId,
          name: input.name.trim(),
          title: input.title.trim(),
          email: normalizeEmail(input.email),
          phone: input.phone.trim(),
          teaches: input.teaches,
          availability: input.teaches ? sortWindows(input.availability) : [],
        };
        displayName = input.name.trim();
      }

      if (login) Object.assign(login, { displayName, needsSetup: false });
      me = { ...who, displayName, needsSetup: false };
      notify();
      const { memberId: _m, ...account } = me;
      return reply(account);
    },

    getManagerProfile: async (id) => reply(managers[id]),

    async getManagers() {
      requireRole('manager');
      return reply(
        logins
          .filter((l) => l.role === 'manager')
          .map((l) => ({
            accountId: l.accountId,
            memberId: l.memberId,
            name: managers[l.accountId]?.name ?? l.displayName,
            title: managers[l.accountId]?.title ?? '',
            email: l.email ?? managers[l.accountId]?.email ?? '',
            needsSetup: !!l.needsSetup,
          }))
          .sort((a, b) => a.memberId.localeCompare(b.memberId)),
      );
    },

    async createManagerAccount(name, password) {
      requireRole('manager');
      if (!name.trim()) throw new Error('Enter the manager’s name.');
      if (name.trim().length > NAME_MAX) throw new Error(`Keep the name under ${NAME_MAX} characters.`);
      checkNewPassword(password);
      const memberId = nextStaffNumber();
      // They fill in their own details on first sign-in.
      logins.push({ memberId, role: 'manager', accountId: `mgr-${memberId}`, displayName: name.trim(), password, needsSetup: true });
      notify();
      return reply({ memberId });
    },

    async changeMyPassword(current, next) {
      const who = requireRole('family', 'instructor', 'manager');
      checkNewPassword(next);
      const login = logins.find((l) => l.accountId === who.accountId);
      if (!login || login.password !== current) throw new Error('Your current password isn’t right.');
      if (current === next) throw new Error('Pick a password that’s different from the one you have now.');
      login.password = next;
      return reply(undefined);
    },

    async resetAccountPassword(accountId, password) {
      const who = requireRole('manager');
      checkNewPassword(password);
      const login = logins.find((l) => l.accountId === accountId);
      if (!login) throw new Error('That person doesn’t have a sign-in yet.');
      if (accountId === who.accountId) throw new Error('Change your own password in Settings.');
      login.password = password;
      pushNotification(accountId, 'A manager reset your password', 'Change it to one only you know, in Settings.', 'note');
      notify();
      return reply({ memberId: login.memberId });
    },

    // Sample data never sends real email, and showing a code on screen would let anyone reset anyone.
    async sendPasswordReset() {
      throw new Error(NO_RESET_EMAIL);
    },
    async finishPasswordReset() {
      throw new Error(NO_RESET_EMAIL);
    },

    async signOut() {
      me = null;
      sampleSignIn.set(null);
    },

    async deleteMyAccount(confirm) {
      const who = requireRole('family', 'instructor', 'manager');
      if (confirm.trim().toUpperCase() !== 'DELETE') throw new Error('Type DELETE to confirm.');
      if (who.role === 'manager' && logins.filter((l) => l.role === 'manager').length <= 1) {
        throw new Error('You’re the only manager. Add another manager before deleting this account.');
      }
      deleteAccount(who);
      me = null;
      sampleSignIn.set(null);
      notify();
    },

    async confirmFamilyMembership(familyId) {
      requireRole('manager');
      const family = db.families.find((f) => f.id === familyId);
      if (!family || family.memberId.startsWith('deleted-')) throw new Error('That family is gone.');
      if (family.membershipConfirmed) return reply(undefined); // duplicate tap
      family.membershipConfirmed = true;
      pushNotification(familyId, 'Membership confirmed', 'The club confirmed your membership. You can book lessons now.', 'request');
      notify();
      return reply(undefined);
    },

    async removeFamily(familyId, confirm) {
      requireRole('manager');
      if (confirm.trim().toUpperCase() !== 'REMOVE') throw new Error('Confirm the removal first.');
      const login = logins.find((l) => l.role === 'family' && l.accountId === familyId);
      if (!login) throw new Error('That family has no account to remove (it may be removed already).');
      deleteAccount(login);
      notify();
    },

    async getDeletedAccounts() {
      requireRole('manager');
      purgeDeleted();
      return reply(deleted.map((d) => ({ ...d.info, problem: d.info.restoredAt ? undefined : restoreProblem(d) })));
    },

    async restoreDeletedAccount(deletedId) {
      const who = requireRole('manager');
      purgeDeleted();
      const d = deleted.find((x) => x.info.id === deletedId);
      if (!d) throw new Error('That deleted account isn’t on the list any more.');
      const problem = restoreProblem(d);
      if (problem) throw new Error(problem);
      const s = d.snapshot;
      const today = pacificNow().slice(0, 10);
      const result: RestoreResult = {
        role: d.info.role,
        displayName: d.info.displayName,
        memberId: d.info.memberId,
        requestsBack: 0,
        requestsLost: 0,
        slotsBack: 0,
        slotsLost: 0,
        signupsBack: 0,
        signupsLost: 0,
      };
      // Staff numbers are only for signing in: if someone got theirs meanwhile, give the next free one.
      if (d.info.role !== 'family' && logins.some((l) => l.memberId === d.info.memberId)) {
        const numbers = [...logins.map((l) => l.memberId), ...deleted.map((x) => x.info.memberId)].filter((m) => /^\d+$/.test(m)).map(Number);
        result.memberId = String(Math.max(0, ...numbers) + 1).padStart(2, '0');
        result.newMemberId = true;
      }
      const accountId = d.info.role === 'manager' ? `mgr-${result.memberId}` : d.info.accountId;
      const isPast = (slot: Slot) => (slot.bookingType === 'recurring' ? (slot.recurrence?.endDate ?? '9999') : slot.start.slice(0, 10)) < today;

      // Requests cancelled by the delete: a family's own, or another family's in an instructor's half-booked open time.
      const restoreRequests = () => {
        for (const saved of s.requests) {
          const r = db.requests.find((x) => x.id === saved.id && x.status === 'cancelled');
          const slot = r?.slotId ? db.slots.find((x) => x.id === r.slotId) : undefined;
          // Only waiting requests come back (a paid one's charges were removed).
          let ok = !!r && (saved.status === 'pending' || saved.status === 'approved');
          if (r && r.slotId) {
            ok = !!slot && slot.status !== 'cancelled' && !isPast(slot) && liveOn(slot.id).length < capacity(slot);
            if (ok && slot) {
              try {
                checkSwimmerFree(r.swimmerId, slot, slot.id);
              } catch {
                ok = false;
              }
            }
          }
          if (!r || !ok) {
            result.requestsLost += 1;
            continue;
          }
          r.status = saved.status;
          r.updatedAt = now();
          refreshSlot(r.slotId);
          result.requestsBack += 1;
        }
      };
      if (d.info.role === 'family' && s.family) {
        const family = db.families.find((f) => f.id === accountId);
        if (family) Object.assign(family, { ...s.family, swimmerIds: family.swimmerIds });
        for (const saved of s.swimmers ?? []) {
          const sw = db.swimmers.find((x) => x.id === saved.id && x.familyId === accountId);
          if (!sw) continue;
          Object.assign(sw, saved);
          if (saved.assignedInstructorId && !db.instructors.some((i) => i.id === saved.assignedInstructorId)) sw.assignedInstructorId = undefined;
        }
        restoreRequests();
        for (const saved of s.signups) {
          const signup = db.programSignups.find((x) => x.id === saved.id && x.status === 'cancelled');
          const program = signup && db.programs.find((p) => p.id === signup.programId);
          const live = program ? db.programSignups.filter((x) => x.programId === program.id && x.status !== 'cancelled') : [];
          if (!signup || !program || program.status !== 'open' || program.endsOn < today || live.some((x) => x.swimmerId === signup.swimmerId)) {
            result.signupsLost += 1;
            continue;
          }
          // Back in the same place if a spot is still free (a waiting signup waits for approval again); otherwise the waitlist.
          setSignupStatus(signup, spotsHeld(program.id) >= program.capacity ? 'waitlisted' : saved.status === 'enrolled' ? 'enrolled' : 'pending');
          result.signupsBack += 1;
        }
        for (const saved of s.slips) {
          const x = db.lessonRecords.find((y) => y.id === saved.id && y.signedName === 'Deleted account');
          if (x) x.signedName = saved.signedName;
        }
      } else if (d.info.role === 'instructor' && s.instructor) {
        const i = db.instructors.find((x) => x.id === accountId);
        if (i) Object.assign(i, { active: s.instructor.active, bio: s.instructor.bio, photoUrl: s.instructor.photoUrl, age: s.instructor.age });
        for (const slotId of s.slots) {
          const slot = db.slots.find((x) => x.id === slotId && x.status === 'cancelled');
          let ok = !!slot && !isPast(slot);
          if (ok && slot) {
            try {
              checkInstructorFree(slot, slot.id);
            } catch {
              ok = false;
            }
          }
          if (!slot || !ok) {
            result.slotsLost += 1;
            continue;
          }
          slot.status = 'open';
          refreshSlot(slot.id);
          result.slotsBack += 1;
        }
        restoreRequests();
      } else if (s.manager) {
        managers[accountId] = { ...s.manager, id: accountId };
      }

      if (s.photo) photos[accountId] = s.photo;
      for (const n of s.notes) if (!db.notes.some((x) => x.id === n.id)) db.notes.push(n);
      for (const n of s.notifications) if (!db.notifications.some((x) => x.id === n.id)) db.notifications.push({ ...n, accountId });
      pushNotification(accountId, 'Welcome back', 'A manager restored your account. Sign in with your member number and your old password.', 'note');
      logins.push({ ...s.login, memberId: result.memberId, accountId });

      Object.assign(d.info, {
        restoredAt: now(),
        restoredBy: managers[who.accountId]?.name ?? who.displayName,
        restoredMemberId: result.newMemberId ? result.memberId : undefined,
      });
      d.snapshot = { login: d.snapshot.login, notes: [], notifications: [], requests: [], signups: [], slips: [], slots: [] };
      notify();
      return reply(result);
    },

    async eraseDeletedAccount(deletedId) {
      requireRole('manager');
      const at = deleted.findIndex((x) => x.info.id === deletedId);
      if (at < 0) throw new Error('That deleted account isn’t on the list any more.');
      if (deleted[at].info.restoredAt) throw new Error('That account was restored, so it can’t be erased here.');
      deleted.splice(at, 1);
      notify();
    },

    getInstructors: async () => reply(db.instructors.map(withSetupStatus)),
    getInstructor: async (id) => {
      const i = db.instructors.find((x) => x.id === id);
      return reply(i && withSetupStatus(i));
    },

    async createInstructorAccount(input) {
      requireRole('manager');
      if (!input.name.trim()) throw new Error('Enter the instructor’s name.');
      if (input.name.trim().length > NAME_MAX) throw new Error(`Keep the name under ${NAME_MAX} characters.`);
      if (input.email?.trim() && !looksLikeEmail(input.email)) throw new Error('That email doesn’t look right.');
      const years = input.yearsExperience ?? 0;
      if (!Number.isInteger(years) || years < 0 || years > YEARS_MAX) throw new Error('Years teaching has to be a number from 0 to 70.');
      if ((input.bio ?? '').length > 500) throw new Error('Keep the bio under 500 characters.');
      const ages = input.preferredAges ?? { min: 3, max: 17 };
      if (!(ages.min >= 3 && ages.max <= 17 && ages.min <= ages.max)) throw new Error('Enter the ages they teach, from 3 to 17.');
      if (input.password.length < 8) throw new Error('The password needs at least 8 characters.');
      const instructorId = newId('ins');
      db.instructors.push({
        id: instructorId,
        name: input.name.trim(),
        gender: input.gender ?? 'unspecified',
        yearsExperience: years,
        bio: input.bio?.trim() ?? '',
        preferredAges: ages,
        levelsTaught: input.levelsTaught ?? ['beginner'],
        active: true,
        tier: input.tier ?? 'junior',
      });
      const memberId = nextStaffNumber();
      logins.push({
        memberId,
        role: 'instructor',
        accountId: instructorId,
        displayName: input.name.trim(),
        password: input.password,
        // Prefills their email in setup; they still confirm it with a code.
        email: input.email?.trim() ? normalizeEmail(input.email) : undefined,
        emailVerified: false,
        // They fill in their own profile and weekly availability on first sign-in.
        needsSetup: true,
      });
      notify();
      return reply({ instructorId, memberId });
    },

    async getFamily(id) {
      const family = db.families.find((f) => f.id === id);
      return reply(family);
    },

    async getFamilies(filter) {
      const who = requireRole('family', 'instructor', 'manager');
      return reply(db.families.filter((f) => (who.role !== 'family' || f.id === who.accountId) && (!filter.ids || filter.ids.includes(f.id))));
    },

    getSwimmers: async (filter) => {
      // Same read rule as the database (instructor_works_with_family): an
      // instructor gets a swimmer's notes (allergies, medical needs) only for
      // families they work with. Everyone else's come without them.
      const ins = me?.role === 'instructor' ? me.accountId : undefined;
      const worksWith = (familyId: string) =>
        db.requests.some(
          (r) =>
            r.familyId === familyId &&
            (r.instructorId === ins ||
              db.slots.find((x) => x.id === r.slotId)?.instructorId === ins ||
              (r.status === 'pending' && !r.slotId && !r.instructorId)),
        ) ||
        db.lessonRecords.some((x) => x.familyId === familyId && x.instructorId === ins) ||
        db.swimmers.some((w) => w.familyId === familyId && w.assignedInstructorId === ins) ||
        db.offers.some((o) => o.instructorId === ins && o.swimmerIds.some((id) => db.swimmers.find((w) => w.id === id)?.familyId === familyId));
      return reply(
        db.swimmers
          .filter(
            (s) =>
              (!filter.familyId || s.familyId === filter.familyId) &&
              (!filter.ids || filter.ids.includes(s.id)) &&
              (!filter.instructorId || s.assignedInstructorId === filter.instructorId) &&
              (!filter.onWaitlist || s.onWaitlist),
          )
          .map((s) => (!ins || !s.notes || worksWith(s.familyId) ? s : { ...s, notes: undefined })),
      );
    },

    async updateSwimmer(swimmerId, details) {
      const who = requireRole('family', 'manager');
      const swimmer = db.swimmers.find((s) => s.id === swimmerId);
      if (!swimmer) throw new Error(`Swimmer ${swimmerId} not found`);
      if (who.role === 'family' && swimmer.familyId !== who.accountId) {
        throw new Error('You can only edit your own swimmers.');
      }
      if (details.name !== undefined && !details.name.trim()) throw new Error('Enter the swimmer’s name.');
      if (details.name !== undefined && details.name.trim().length > NAME_MAX) throw new Error(`Keep the name under ${NAME_MAX} characters.`);
      if (details.pronouns && details.pronouns.trim().length > PRONOUNS_MAX) throw new Error(`Keep pronouns under ${PRONOUNS_MAX} characters.`);
      if (details.age !== undefined) {
        const ageProblem = checkSwimmerAge(details.age, details.name?.trim() || swimmer.name);
        if (ageProblem) throw new Error(ageProblem);
      }
      // Only the fields on the details page (not the instructor or waitlist, which staff set).
      const editable = ['name', 'pronouns', 'age', 'experience', 'parentEstimatedLevel', 'goals', 'notes'] as const;
      for (const k of editable) if (k in details) Object.assign(swimmer, { [k]: details[k] });
      notify();
      return reply(swimmer);
    },

    async getSlots(filter) {
      return reply(
        db.slots
          .filter((s) => slotInList(filter, s))
          .sort((a, b) => a.start.localeCompare(b.start))
          .map((s) => ({ ...s, placesTaken: liveOn(s.id).length })),
      );
    },

    async createSlot(input) {
      const who = requireRole('instructor', 'manager');
      if (who.role === 'instructor' && input.instructorId !== who.accountId) {
        throw new Error('Instructors can only open slots for themselves.');
      }
      if (input.start <= pacificNow()) throw new Error('Pick a time in the future.');
      if (!fitsPoolHours(input.start.slice(11, 16), input.lengthMinutes)) {
        throw new Error(`Lessons must fit between ${twelveHour(POOL_OPEN)} and ${twelveHour(POOL_CLOSE)}.`);
      }
      // Same as create_slot(): the weekly pattern comes from the start time; changed weeks
      // only come through moveOccurrence.
      let recurrence: Slot['recurrence'];
      if (input.bookingType === 'recurring') {
        const r = input.recurrence;
        if (!r?.endDate) throw new Error('A weekly series needs a start and an end date.');
        if (r.endDate < input.start.slice(0, 10)) throw new Error('The end date is before the first lesson.');
        if (r.endDate > addDaysTo(input.start, 7 * (MAX_SERIES_WEEKS - 1)).slice(0, 10)) {
          throw new Error(`A weekly series can be at most ${MAX_SERIES_WEEKS} weeks long.`);
        }
        const { exceptions: _ignored, ...rest } = r;
        recurrence = rest;
      }
      checkInstructorFree({ ...input, recurrence });
      const slot: Slot = { lessonType: 'private', ...input, recurrence, id: newId('slot'), status: 'open', createdAt: now() };
      db.slots.push(slot);
      notify();
      return reply(slot);
    },

    async cancelSlot(slotId) {
      const who = requireRole('instructor', 'manager');
      const slot = db.slots.find((s) => s.id === slotId);
      if (!slot) throw new Error(`Slot ${slotId} not found`);
      if (who.role === 'instructor' && slot.instructorId !== who.accountId) {
        throw new Error('Instructors can only cancel their own slots.');
      }
      cancelSlotNow(slot);
      notify();
      return reply(slot);
    },

    async getRequests(filter) {
      return reply(
        db.requests
          .filter((r) => requestInList(filter, r))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      );
    },

    async createRequest(input) {
      const who = requireRole('family', 'manager');
      if (who.role === 'family' && input.familyId !== who.accountId) {
        throw new Error('You can only request lessons for your own family.');
      }
      let instructorId = input.instructorId;
      if (input.slotId) {
        const slot = db.slots.find((s) => s.id === input.slotId);
        if (!slot) throw new Error(`Slot ${input.slotId} not found`);
        const existing = db.requests.find(
          (r) => r.slotId === slot.id && r.swimmerId === input.swimmerId && LIVE.includes(r.status),
        );
        if (existing) return reply(existing); // duplicate tap
        if (slot.status !== 'open' || liveOn(slot.id).length >= capacity(slot)) {
          throw new Error('That slot is no longer open.');
        }
        const nowText = pacificNow();
        if (!occurrences(slot).some((o) => o.start > nowText)) throw new Error('That time has already passed.');
        checkSwimmerFree(input.swimmerId, slot);
        instructorId = slot.instructorId;
      } else {
        const existing = db.requests.find(
          (r) =>
            !r.slotId &&
            r.swimmerId === input.swimmerId &&
            r.status === 'pending' &&
            r.bookingType === input.bookingType &&
            r.lengthMinutes === input.lengthMinutes &&
            r.instructorId === input.instructorId &&
            (r.lessonType ?? 'private') === (input.lessonType ?? 'private') &&
            (r.preferredTimes ?? '') === (input.preferredTimes?.trim() ?? ''),
        );
        if (existing) return reply(existing);
      }
      requireConfirmedMembership(input.familyId);
      const slot = db.slots.find((s) => s.id === input.slotId);
      const request: Request = {
        ...input,
        lessonType: slot?.lessonType ?? input.lessonType ?? 'private',
        preferredTimes: input.preferredTimes?.trim() || undefined,
        instructorId,
        id: newId('req'),
        status: 'pending',
        createdAt: now(),
        updatedAt: now(),
      };
      db.requests.push(request);
      refreshSlot(request.slotId);
      notify();
      return reply(request);
    },

    async approveRequest(requestId) {
      requireRole('manager');
      const r = findRequest(requestId);
      if (r.status === 'approved') return reply(r);
      if (r.status !== 'pending') throw new Error(`Only pending requests can be approved (this one is ${r.status}).`);
      requireTime(r, 'approved');
      const slot = db.slots.find((s) => s.id === r.slotId);
      if (slot && !hasDatesAhead(slot)) throw new Error('That lesson time has already passed. Decline the request instead.');
      return setStatus(r, 'approved');
    },

    async denyRequest(requestId, reason) {
      requireRole('manager');
      if (!reason.trim()) throw new Error('A denial reason is required.');
      const r = findRequest(requestId);
      if (r.status === 'denied') return reply(r);
      // Deny is only offered on waiting requests; a stale screen mustn't undo an approval.
      if (r.status === 'approved') throw new Error('This request was already approved. Refresh to see it.');
      if (r.status !== 'pending') throw new Error(`Only pending requests can be denied (this one is ${r.status}).`);
      return setStatus(r, 'denied', reason.trim());
    },

    async cancelMyRequest(requestId) {
      const who = requireRole('family');
      const r = db.requests.find((x) => x.id === requestId && x.familyId === who.accountId);
      if (!r) throw new Error(`Request ${requestId} not found`);
      if (r.status === 'cancelled') return reply(r);
      if (r.status === 'denied') throw new Error('This request was already declined.');
      if (r.status !== 'pending' && r.status !== 'approved') {
        throw new Error('Only a request that isn’t paid for yet can be withdrawn. To give up a booked lesson, cancel it from its details on the calendar.');
      }
      return setStatus(r, 'cancelled');
    },

    // Same rules and words as cancel_booking() in supabase/launch.sql.
    async cancelBooking(requestId) {
      const who = requireRole('family', 'manager');
      const r = db.requests.find((x) => x.id === requestId && (who.role === 'manager' || x.familyId === who.accountId));
      if (!r) throw new Error('That lesson isn’t on the list any more.');
      if (r.status === 'cancelled') return reply(r);
      if (r.status !== 'confirmed') throw new Error('This lesson isn’t booked yet. Withdraw the request instead.');
      const slot = db.slots.find((s) => s.id === r.slotId);
      const ahead = slot ? lessonsAhead(slot) : [];
      if (slot && !ahead.length) throw new Error('This lesson has already happened, so it can’t be cancelled.');
      // Dates after this are free to cancel. A manager cancelling never leaves a charge.
      const cutoff = who.role === 'family' ? freeCancelAfter() : pacificNow();
      const mine = (c: MemberCharge) => c.requestId === r.id && (!c.lessonAt || c.lessonAt > cutoff);
      db.charges = db.charges.filter((c) => !(mine(c) && c.status === 'pending'));
      const billed = db.charges.some((c) => mine(c) && c.status === 'billed');
      const free = slot ? ahead.filter((o) => o.start > cutoff).length : 1;
      const kept = slot ? ahead.length - free : 0;
      Object.assign(r, { status: 'cancelled', cancelledAt: now(), updatedAt: now() });
      refreshSlot(r.slotId);

      const name = db.swimmers.find((s) => s.id === r.swimmerId)?.name ?? 'A swimmer';
      const lesson = !slot
        ? 'a lesson'
        : r.bookingType === 'recurring'
          ? `the weekly lesson that started ${shortDay(slot.start)}`
          : `the lesson on ${shortDay(slot.start)}`;
      const refund = !free
        ? undefined
        : billed
          ? 'It was already billed to the member account.'
          : r.paymentMethod === 'card'
            ? `It was paid by card (${r.paymentRef ?? ''}).`
            : r.paymentMethod === 'desk'
              ? 'It was paid at the front desk.'
              : undefined;
      if (who.role === 'family') {
        pushNotification(
          r.familyId,
          `You cancelled ${name}’s lesson`,
          `You cancelled ${lesson}.${kept ? ' One date was less than 24 hours away, so its charge stays.' : ''}${refund ? ' The club will sort out your refund.' : ''}`,
          'request',
        );
      } else {
        pushNotification(r.familyId, `Cancelled: ${name}’s lesson`, `The club cancelled ${lesson}. You won’t be charged for dates that hadn’t happened yet.`, 'request');
      }
      if (slot) {
        pushNotification(slot.instructorId, 'Lesson cancelled', `${name} won’t be coming to ${lesson}. The time is open for other families again.`, 'request');
      }
      if (refund) {
        pushNotification('managers', 'Refund needed', `${name} (request ${r.id}): ${lesson} was cancelled. ${refund} Refund the dates that won’t happen.`, 'payment');
      } else if (who.role === 'family') {
        pushNotification('managers', 'Lesson cancelled by the family', `${name}: ${lesson}. The time is open again.`, 'request');
      }
      notify();
      return reply(r);
    },

    async confirmRequest(requestId) {
      const who = requireRole('family', 'manager');
      const r = findRequest(requestId);
      if (who.role === 'family' && r.familyId !== who.accountId) {
        throw new Error('You can only check out your own requests.');
      }
      if (r.status === 'confirmed') return reply(r);
      if (r.status !== 'approved') {
        throw new Error(`Checkout opens after a manager approves the request (this one is ${r.status}).`);
      }
      requireTime(r, 'booked');
      requireConfirmedMembership(r.familyId);
      return setStatus(r, 'confirmed');
    },

    async startCheckout(requestId) {
      // Sample mode: the card button books it straight away (no money moves).
      const who = requireRole('family', 'manager');
      const r = findRequest(requestId);
      if (r.status === 'approved' && r.familyId === who.accountId) requireConfirmedMembership(r.familyId);
      if (r.status === 'approved' && (who.role === 'manager' || r.familyId === who.accountId) && r.slotId) {
        const slot = db.slots.find((s) => s.id === r.slotId);
        const instructor = db.instructors.find((i) => i.id === (r.instructorId ?? slot?.instructorId));
        Object.assign(r, {
          paymentMethod: 'card',
          paymentRef: 'sample',
          amountCents: lessonPriceCents(instructor?.tier, r.lessonType, r.lengthMinutes),
        });
      }
      const request = await this.confirmRequest(requestId);
      return { kind: 'confirmed', request };
    },

    // Sample checkout never leaves a card page open.
    cancelCheckout: async () => reply(undefined, 0),

    getSettings: async () => reply({ paymentsMode: 'sample' as const, memberBilling: true }, 0),

    async getLessonRecords(filter) {
      return reply(
        db.lessonRecords
          .filter((x) => !filter.familyId || x.familyId === filter.familyId)
          .filter((x) => !filter.instructorId || x.instructorId === filter.instructorId)
          .filter((x) => !filter.requestId || x.requestId === filter.requestId)
          .filter((x) => !filter.voucherId || x.voucherId === filter.voucherId)
          .filter((x) => !filter.toFollowUp || !!x.disputedAt || (!x.signedAt && Date.now() - Date.parse(x.filledAt) > UNSIGNED_AFTER_MS))
          .sort((a, b) => b.lessonAt.localeCompare(a.lessonAt)),
      );
    },

    async saveLessonRecord(input) {
      const who = requireRole('instructor', 'manager');
      const r = findRequest(input.requestId);
      // A booking cancelled partway still gets slips for the weeks already taught.
      if (r.status !== 'confirmed' && !(r.cancelledAt && input.lessonAt.slice(0, 19) < pacificNow(new Date(r.cancelledAt)))) {
        throw new Error(`Only booked lessons get a lesson record (this one is ${r.status}).`);
      }
      const slot = db.slots.find((s) => s.id === r.slotId);
      // The instructor who had the lesson that week (an approved trade moves only the weeks after it).
      const owner = (slot && lessonInstructorAt(slot, input.lessonAt.slice(0, 19))) ?? r.instructorId;
      if (who.role === 'instructor' && owner !== who.accountId) {
        throw new Error('You can only fill in records for your own lessons.');
      }
      if (!lessonStarted(input.lessonAt)) {
        throw new Error('This lesson hasn’t happened yet. Fill out the slip once it has started.');
      }
      // Only dates the booking covers (same rule as save_lesson_record()).
      if (input.lessonAt.slice(0, 19) < bookedSince(r)) throw new Error('That week was before this lesson was booked.');
      let x = db.lessonRecords.find((y) => y.requestId === r.id && y.lessonAt === input.lessonAt);
      if (x?.signedAt) throw new Error('This record is already signed, so it can’t be changed.');
      const fields = {
        attendance: input.attendance,
        levelWorkedOn: input.levelWorkedOn,
        skills: [...input.skills],
        notes: input.notes.trim(),
        filledAt: now(),
      };
      if (x) Object.assign(x, fields);
      else {
        x = {
          id: newId('rec'),
          requestId: r.id,
          slotId: r.slotId,
          swimmerId: r.swimmerId,
          familyId: r.familyId,
          instructorId: owner,
          lessonAt: input.lessonAt,
          lengthMinutes: r.lengthMinutes,
          lessonType: r.lessonType ?? 'private',
          priceCents: lessonPriceCents(db.instructors.find((i) => i.id === owner)?.tier, r.lessonType, r.lengthMinutes),
          ...fields,
        };
        db.lessonRecords.push(x);
        // Tell the family there's a slip waiting for their signature (same text as the database trigger).
        const swimmer = db.swimmers.find((s) => s.id === r.swimmerId)?.name ?? 'your swimmer';
        pushNotification(
          r.familyId,
          `Lesson slip to sign: ${swimmer}`,
          `${accountName(x.instructorId ?? '')} filled out the slip for the lesson on ${shortDay(x.lessonAt)}. Check it and sign under Lessons to sign, unless you already signed at the pool.`,
          'request',
        );
      }
      notify();
      return reply(x);
    },

    async signLessonRecord(recordId, signature) {
      const who = requireRole('family', 'instructor', 'manager');
      const x = db.lessonRecords.find((y) => y.id === recordId);
      if (!x) throw new Error(`Lesson record ${recordId} not found`);
      if (who.role === 'family' && x.familyId !== who.accountId) {
        throw new Error('You can only sign your own lesson records.');
      }
      if (who.role === 'instructor' && x.instructorId !== who.accountId) {
        throw new Error('You can only collect signatures for your own lessons.');
      }
      if (x.signedAt) return reply(x);
      if (!signature.name.trim()) throw new Error('Type the parent’s name to sign.');
      if (signature.path.length < 10) throw new Error('Please sign in the box first.');
      Object.assign(x, {
        signedName: signature.name.trim(),
        signaturePath: signature.path,
        signedAt: now(),
        signedVia: who.role === 'family' ? 'family-app' : 'in-person',
      });
      notify();
      return reply(x);
    },

    async instructorSignLessonRecord(recordId, signature) {
      const who = requireRole('instructor', 'manager');
      const x = db.lessonRecords.find((y) => y.id === recordId);
      if (!x) throw new Error(`Lesson record ${recordId} not found`);
      if (who.role === 'instructor' && x.instructorId !== who.accountId) {
        throw new Error('You can only sign the slips for your own lessons.');
      }
      if (x.instructorSignedAt) return reply(x);
      if (!signature.name.trim()) throw new Error('Type your name to sign.');
      if (signature.path.length < 10) throw new Error('Please sign in the box first.');
      Object.assign(x, {
        instructorSignedName: signature.name.trim(),
        instructorSignaturePath: signature.path,
        instructorSignedAt: now(),
      });
      notify();
      return reply(x);
    },

    async moveOccurrence(slotId, date, newStart) {
      const who = requireRole('instructor', 'manager');
      const slot = db.slots.find((s) => s.id === slotId);
      if (!slot) throw new Error(`Slot ${slotId} not found`);
      if (who.role === 'instructor' && slot.instructorId !== who.accountId) {
        throw new Error('Instructors can only change their own lessons.');
      }
      if (slot.bookingType !== 'recurring' || !slot.recurrence) throw new Error('Only a weekly series has dates to change.');
      const usual = occurrences({ ...slot, recurrence: { ...slot.recurrence, exceptions: {} } }).find((o) => o.date === date);
      if (!usual) throw new Error('That date isn’t part of this series.');
      const exceptions = { ...slot.recurrence.exceptions };
      const wasSkipped = date in exceptions && exceptions[date] === null;
      const oldAt = exceptions[date] ?? usual.start;
      const moveProblem = checkMove(oldAt, newStart === usual.start ? null : newStart, slot.lengthMinutes);
      if (moveProblem) throw new Error(moveProblem);
      if (newStart === null || newStart === usual.start) {
        if (newStart === null) exceptions[date] = null;
        else delete exceptions[date];
      } else {
        const one = { instructorId: slot.instructorId, start: newStart, lengthMinutes: slot.lengthMinutes, bookingType: 'one-time' as const };
        checkInstructorFree(one, slot.id);
        const rest = { ...slot, recurrence: { ...slot.recurrence, exceptions: { ...exceptions, [date]: null } } };
        if (firstClash(one, rest)) throw new Error('That time overlaps another week of this series.');
        for (const r of liveOn(slot.id)) checkSwimmerFree(r.swimmerId, { ...one, id: slot.id } as Slot, slot.id);
        exceptions[date] = newStart;
      }
      slot.recurrence = { ...slot.recurrence, exceptions };
      // Same as move_occurrence(): the member charge follows the change, the family is
      // told, and managers hear when money needs refunding (or a date was added).
      const unchanged = (wasSkipped && newStart === null) || (!wasSkipped && newStart === oldAt);
      if (!unchanged) {
        for (const r of liveOn(slot.id)) {
          const who = db.swimmers.find((s) => s.id === r.swimmerId)?.name;
          let removed = 0;
          if (r.status === 'confirmed') {
            const mine = db.charges.filter((c) => c.requestId === r.id);
            if (newStart === null) {
              const before = db.charges.length;
              db.charges = db.charges.filter((c) => !(c.requestId === r.id && c.lessonAt === oldAt && c.status === 'pending'));
              removed = before - db.charges.length;
              const billed = mine.filter((c) => c.lessonAt === oldAt && c.status === 'billed').length;
              if (billed > 0 || r.paymentMethod === 'card' || r.paymentMethod === 'desk') {
                pushNotification('managers', 'Refund needed', `The lesson on ${shortDay(oldAt)} for ${who ?? 'a swimmer'} (request ${r.id}) was skipped after it was ${paidHow(r, billed)}. Refund that date.`, 'payment');
              }
            } else if (wasSkipped) {
              if (r.paymentMethod === 'member-account') {
                const family = db.families.find((f) => f.id === r.familyId);
                const instructor = db.instructors.find((i) => i.id === (r.instructorId ?? slot.instructorId));
                const amount = mine.length ? Math.max(...mine.map((c) => c.amountCents)) : r.amountCents;
                if (amount !== undefined && !mine.some((c) => c.lessonAt === newStart)) {
                  db.charges.push({
                    id: newId('chg'),
                    familyId: r.familyId,
                    memberId: family?.memberId ?? '',
                    requestId: r.id,
                    lessonAt: newStart,
                    amountCents: amount,
                    description: describeChargeLesson(who, r, instructor?.name, newStart),
                    billingMonth: newStart.slice(0, 7),
                    status: 'pending',
                    createdAt: now(),
                  });
                }
              } else if (r.paymentMethod === 'card' || r.paymentMethod === 'desk') {
                pushNotification('managers', 'Lesson date added', `The skipped week of ${shortDay(oldAt)} for ${who ?? 'a swimmer'} (request ${r.id}) is back on ${shortDay(newStart)}. It was paid ${r.paymentMethod === 'card' ? 'by card' : 'at the front desk'} without this date.`, 'payment');
              }
            } else if (mine.some((c) => c.lessonAt === newStart)) {
              db.charges = db.charges.filter((c) => !(c.requestId === r.id && c.lessonAt === oldAt && c.status === 'pending'));
            } else {
              const instructor = db.instructors.find((i) => i.id === (r.instructorId ?? slot.instructorId));
              for (const c of mine) {
                if (c.lessonAt !== oldAt) continue;
                Object.assign(c, {
                  lessonAt: newStart,
                  // A billed charge stays on the statement it was billed on.
                  billingMonth: c.status === 'pending' ? newStart.slice(0, 7) : c.billingMonth,
                  description: describeChargeLesson(who, r, instructor?.name, newStart),
                });
              }
            }
          }
          pushNotification(
            r.familyId,
            `Changed: ${who ?? 'your swimmer'}’s lesson on ${shortDay(oldAt)}`,
            newStart === null
              ? `There’s no lesson that week. The other weeks stay the same.${removed > 0 ? ' It was taken off your member account.' : ''}`
              : `That week’s lesson is now ${shortDay(newStart)}. The other weeks stay the same.`,
            'request',
          );
        }
      }
      notify();
      return reply(slot);
    },

    async pickUpRequest(requestId, slotId) {
      const who = requireRole('instructor');
      const r = findRequest(requestId);
      if (r.status !== 'pending' || r.slotId || r.instructorId) {
        if (r.instructorId === who.accountId && r.slotId === slotId) return reply(r); // duplicate tap
        throw new Error('Another instructor already picked up this request.');
      }
      const slot = db.slots.find((s) => s.id === slotId);
      if (!slot || slot.instructorId !== who.accountId) throw new Error('Pick one of your own open times.');
      if (slot.status !== 'open' || liveOn(slot.id).length >= capacity(slot)) throw new Error('That time is no longer open.');
      if (slot.lengthMinutes !== r.lengthMinutes) throw new Error(`This request is for ${r.lengthMinutes} minutes.`);
      if (slot.bookingType !== r.bookingType) {
        throw new Error(r.bookingType === 'recurring' ? 'This family wants a weekly time.' : 'This family wants a one-time lesson.');
      }
      const wanted = r.lessonType ?? 'private';
      if ((slot.lessonType ?? 'private') !== wanted) {
        throw new Error(wanted === 'semi-private' ? 'This family wants a semi-private lesson.' : 'This family wants a private lesson.');
      }
      const instructor = db.instructors.find((i) => i.id === who.accountId);
      const swimmer = db.swimmers.find((s) => s.id === r.swimmerId);
      if (instructor && swimmer && !isEligible(instructor, swimmer)) {
        throw new Error('This swimmer’s level isn’t one you teach.');
      }
      checkSwimmerFree(r.swimmerId, slot);
      Object.assign(r, {
        slotId,
        instructorId: who.accountId,
        lessonType: slot.lessonType ?? 'private',
        pickedUpAt: now(),
        updatedAt: now(),
      });
      refreshSlot(slotId);
      notify();
      return reply(r);
    },

    async getOffers(filter) {
      const who = requireRole('family', 'instructor', 'manager');
      const familyId = who.role === 'family' ? who.accountId : filter.familyId;
      const instructorId = who.role === 'instructor' ? who.accountId : filter.instructorId;
      const mine = (o: Offer) =>
        !familyId || o.swimmerIds.some((id) => db.swimmers.find((s) => s.id === id)?.familyId === familyId);
      return reply(
        db.offers
          .filter(mine)
          .filter((o) => !instructorId || o.instructorId === instructorId)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      );
    },

    async sendOffer(input) {
      requireRole('manager');
      const all = [...input.slotIds, ...(input.fallbackSlotIds ?? [])];
      if (input.slotIds.length === 0) throw new Error('Pick at least one time to offer.');
      if (input.swimmerIds.length === 0) throw new Error('Pick at least one swimmer to send it to.');
      const slots = all.map((id) => db.slots.find((s) => s.id === id));
      if (slots.some((s) => !s || s.status !== 'open')) throw new Error('One of those times is no longer open.');
      const instructorId = slots[0]!.instructorId;
      if (slots.some((s) => s!.instructorId !== instructorId)) throw new Error('All the times in one offer must be with the same instructor.');
      if (input.swimmerIds.some((id) => !db.swimmers.some((s) => s.id === id))) throw new Error('Swimmer not found.');
      const o: Offer = {
        id: newId('off'),
        kind: input.kind,
        instructorId,
        slotIds: [...input.slotIds],
        fallbackSlotIds: [...(input.fallbackSlotIds ?? [])],
        swimmerIds: [...input.swimmerIds],
        replies: [],
        status: 'open',
        note: input.note?.trim() || undefined,
        createdAt: now(),
      };
      db.offers.push(o);
      // Tell each family (once, even with siblings), same text as the notify_offer_sent() trigger.
      const offered = db.swimmers.filter((s) => o.swimmerIds.includes(s.id));
      for (const familyId of new Set(offered.map((s) => s.familyId))) {
        const names = offered.filter((s) => s.familyId === familyId).map((s) => s.name.split(' ')[0]);
        pushNotification(
          familyId,
          'New lesson time offered',
          `The club offered ${names.join(' and ')} ${o.slotIds.length === 1 ? 'a time' : `${o.slotIds.length} times`} with ${accountName(instructorId)}. Answer it under “Offers for you” in My requests.`,
          'request',
        );
      }
      notify();
      return reply(o);
    },

    async releaseOfferFallback(offerId) {
      requireRole('manager');
      const o = findOffer(offerId);
      if (o.status !== 'open') throw new Error('This offer is closed.');
      if (o.fallbackSlotIds.length === 0) throw new Error('This offer has no held-back times.');
      o.fallbackReleasedAt ??= now();
      notify();
      return reply(o);
    },

    async answerOffer(offerId, swimmerId, slotId) {
      const who = requireRole('family');
      const o = findOffer(offerId);
      const swimmer = db.swimmers.find((s) => s.id === swimmerId);
      if (!swimmer || swimmer.familyId !== who.accountId || !o.swimmerIds.includes(swimmerId)) {
        throw new Error('This offer isn’t for your swimmer.');
      }
      // A family only gets its own replies back (same as offer_json()).
      const own = () => ({ ...o, replies: o.replies.filter((x) => x.familyId === who.accountId) });
      const before = o.replies.find((x) => x.swimmerId === swimmerId);
      if (before) return reply(own()); // duplicate tap
      if (o.status !== 'open') throw new Error('This offer is closed.');
      let requestId: string | undefined;
      if (slotId) {
        const offered = [...o.slotIds, ...(o.fallbackReleasedAt ? o.fallbackSlotIds : [])];
        if (!offered.includes(slotId)) throw new Error('That time isn’t part of this offer.');
        const slot = db.slots.find((s) => s.id === slotId);
        if (!slot || slot.status !== 'open' || liveOn(slot.id).length >= capacity(slot)) {
          throw new Error('Someone else just took that time. Pick another one.');
        }
        if (!hasDatesAhead(slot)) throw new Error('That time has already passed.');
        checkSwimmerFree(swimmerId, slot);
        requireConfirmedMembership(swimmer.familyId);
        const r: Request = {
          id: newId('req'),
          familyId: swimmer.familyId,
          swimmerId,
          slotId,
          instructorId: slot.instructorId,
          path: o.kind === 'recurring-match' ? 'waitlist-recurring' : 'assigned-back-to-back',
          bookingType: slot.bookingType,
          lengthMinutes: slot.lengthMinutes,
          lessonType: slot.lessonType ?? 'private',
          offerId: o.id,
          status: 'approved', // the manager approved it by sending the offer
          createdAt: now(),
          updatedAt: now(),
        };
        db.requests.push(r);
        refreshSlot(slotId);
        requestId = r.id;
      }
      o.replies.push({ swimmerId, familyId: swimmer.familyId, answer: slotId ? 'accepted' : 'declined', slotId: slotId ?? undefined, requestId, at: now() });
      if (o.swimmerIds.every((id) => o.replies.some((x) => x.swimmerId === id))) o.status = 'closed';
      notify();
      return reply(own());
    },

    async withdrawOffer(offerId) {
      requireRole('manager');
      const o = findOffer(offerId);
      o.status = 'closed';
      notify();
      return reply(o);
    },

    getProfilePhotos: async (ids) => reply(Object.fromEntries(ids.filter((id) => photos[id]).map((id) => [id, photos[id]])), 0),

    async setMyPhoto(photoUrl) {
      const who = requireRole('family', 'instructor', 'manager');
      if (photoUrl && photoUrl.length > 400_000) throw new Error('That picture is too big. Try a smaller one.');
      if (photoUrl) photos[who.accountId] = photoUrl;
      else delete photos[who.accountId];
      const target =
        who.role === 'instructor'
          ? db.instructors.find((i) => i.id === who.accountId)
          : who.role === 'family'
            ? db.families.find((f) => f.id === who.accountId)
            : undefined;
      if (target) target.photoUrl = photoUrl ?? undefined;
      notify();
      return reply(undefined, 50);
    },

    async disputeLessonRecord(recordId, reason) {
      const who = requireRole('family');
      const x = db.lessonRecords.find((y) => y.id === recordId && y.familyId === who.accountId);
      if (!x) throw new Error(`Lesson record ${recordId} not found`);
      if (x.disputedAt) return reply(x);
      if (x.signedVia !== 'in-person') throw new Error('Only a signature made on the coach’s phone can be reported.');
      x.disputedAt = now();
      x.disputeReason = reason.trim() || undefined;
      const v = db.vouchers.find((y) => y.id === x.voucherId);
      if (v && v.status !== 'approved') {
        v.recordIds = v.recordIds.filter((id) => id !== x.id);
        x.voucherId = undefined;
      }
      notify();
      return reply(x);
    },

    async getVouchers(filter) {
      return reply(
        db.vouchers
          .filter((v) => !filter.instructorId || v.instructorId === filter.instructorId)
          .sort((a, b) => b.turnedInAt.localeCompare(a.turnedInAt))
          .slice(0, filter.limit),
      );
    },

    async turnInVoucher() {
      const who = requireRole('instructor');
      const ready = db.lessonRecords.filter(
        (x) => x.instructorId === who.accountId && x.signedAt && x.instructorSignedAt && !x.disputedAt && !x.voucherId,
      );
      if (ready.length === 0) throw new Error('There are no lessons signed by both of you to turn in yet.');
      const v: Voucher = {
        id: newId('vch'),
        instructorId: who.accountId,
        recordIds: ready.sort((a, b) => a.lessonAt.localeCompare(b.lessonAt)).map((x) => x.id),
        turnedInAt: now(),
        status: 'turned-in',
      };
      ready.forEach((x) => (x.voucherId = v.id));
      db.vouchers.push(v);
      notify();
      return reply(v);
    },

    async approveVoucher(voucherId) {
      requireRole('manager');
      const v = db.vouchers.find((y) => y.id === voucherId);
      if (!v) throw new Error(`Voucher ${voucherId} not found`);
      v.status = 'approved';
      v.approvedAt ??= now();
      notify();
      return reply(v);
    },

    syncGoogle: async () =>
      reply({
        configured: false,
        message: 'Google Calendar and Sheet sync run with the shared test database, not the in-memory sample data.',
      }),

    async restoreSession() {
      // Sample data has no sign-in tokens: remember the member ID instead.
      const saved = sampleSignIn.get();
      const login = saved ? logins.find((l) => l.memberId === saved) : undefined;
      if (!login) return undefined;
      return this.signIn(login.memberId, login.password);
    },

    async registerFamily({ memberId, lastName, password }) {
      const id = memberId.trim().toUpperCase();
      const member = db.clubMembers.find((m) => m.memberId.toUpperCase() === id);
      if (!member || member.lastName.trim().toLowerCase() !== lastName.trim().toLowerCase()) {
        throw new Error('We couldn’t find that membership number with that last name. Check your club statement, or ask the front desk.');
      }
      if (member.status !== 'active') throw new Error('That membership isn’t active. Please check with the front desk.');
      if (member.registered || logins.some((l) => l.memberId.toUpperCase() === id)) {
        throw new Error('An account already uses that membership number. Sign in with it instead.');
      }
      if (password.length < 8) throw new Error('The password needs at least 8 characters.');
      const familyId = newId('fam');
      const guardianName = [member.firstName, member.lastName].filter(Boolean).join(' ');
      // Waits for a manager to confirm the membership before it can book (as register_family()).
      db.families.push({ id: familyId, memberId: member.memberId, guardianName, email: member.email ?? '', phone: '', swimmerIds: [], membershipConfirmed: false });
      pushNotification(
        'managers',
        `New family to confirm: ${guardianName}`,
        `Membership ${member.memberId} just signed up. Check it’s a current member, then confirm it under Families.`,
        'request',
      );
      logins.push({ memberId: member.memberId, role: 'family', accountId: familyId, displayName: guardianName, password, needsSetup: true });
      member.registered = true;
      notify();
      const account = await this.signIn(member.memberId, password);
      if (!account) throw new Error('Your account was made, but signing in failed. Try signing in.');
      return account;
    },

    async chargeToMemberAccount(requestId) {
      const who = requireRole('family');
      const r = findRequest(requestId);
      if (r.familyId !== who.accountId) throw new Error('You can only book your own requests.');
      if (r.status === 'confirmed') return reply(r);
      if (r.status !== 'approved') throw new Error(`Booking opens after a manager approves the request (this one is ${r.status}).`);
      requireTime(r, 'booked');
      const family = db.families.find((f) => f.id === r.familyId)!;
      const member = db.clubMembers.find((m) => m.memberId === family.memberId);
      if (member && member.status !== 'active') {
        throw new Error('Your club membership isn’t active, so lessons can’t go on it. Please check with the front desk.');
      }
      const slot = db.slots.find((s) => s.id === r.slotId);
      const instructor = db.instructors.find((i) => i.id === (r.instructorId ?? slot?.instructorId));
      const amount = lessonPriceCents(instructor?.tier, r.lessonType, r.lengthMinutes);
      const swimmer = db.swimmers.find((s) => s.id === r.swimmerId);
      requireConfirmedMembership(r.familyId);
      // One charge per lesson date still ahead, on the statement for the month it happens.
      const dates = slot
        ? occurrences(slot).map((o) => o.start).filter((start) => start > pacificNow())
        : [now().slice(0, 19)];
      for (const start of dates) {
        // They cancelled this same date late (so its charge stayed) and are booking it again: pay for it once.
        const kept = slot && db.charges.find((c) => {
          const old = c.lessonAt === start && c.requestId !== r.id && db.requests.find((x) => x.id === c.requestId);
          return old && old.status === 'cancelled' && old.slotId === r.slotId && old.swimmerId === r.swimmerId;
        });
        if (kept?.status === 'billed') continue;
        if (kept) db.charges = db.charges.filter((c) => c !== kept);
        db.charges.push({
          id: newId('chg'),
          familyId: r.familyId,
          memberId: family.memberId,
          requestId: r.id,
          lessonAt: slot ? start : undefined,
          amountCents: amount,
          description: describeChargeLesson(swimmer?.name, r, instructor?.name, slot ? start : undefined),
          billingMonth: slot ? start.slice(0, 7) : billingMonthOf(now()),
          status: 'pending',
          createdAt: now(),
        });
      }
      Object.assign(r, { paymentRef: 'member-account', paymentMethod: 'member-account', amountCents: amount });
      return setStatus(r, 'confirmed');
    },

    async getManagerCounts() {
      requireRole('manager');
      purgeDeleted();
      return reply(
        managerCounts({
          ...db,
          signups: db.programSignups,
          deleted: deleted.map((d) => ({ ...d.info, problem: d.info.restoredAt ? undefined : restoreProblem(d) })),
        }),
      );
    },

    async searchFamilies(search) {
      const who = requireRole('instructor', 'manager');
      return reply(familySearch(db.families, await backend.getSwimmers({}), search, who.role === 'manager'), 0);
    },

    async getFamiliesFree(day, limit) {
      const who = requireRole('instructor');
      return reply(familiesFree(db.families, await backend.getSwimmers({}), db.instructors.find((i) => i.id === who.accountId), day, limit), 0);
    },

    async getDecidedRequests(search) {
      requireRole('manager');
      return reply(decidedRequests({ ...db, requests: await backend.getRequests({}) }, search), 0);
    },

    async getBillingMonths() {
      requireRole('manager');
      return reply([...new Set(db.charges.map((c) => c.billingMonth))].sort().reverse());
    },

    async getOpenTimes() {
      const who = requireRole('family', 'instructor', 'manager');
      return reply(openTimes(db.slots, db.requests, who.role === 'family' ? who.accountId : undefined));
    },

    async getCalendar(search) {
      const who = requireRole('family', 'manager');
      const [slots, requests] = await Promise.all([backend.getSlots({}), backend.getRequests({})]);
      return reply(calendarPage({ ...db, slots, requests }, search, who.role === 'family' ? who.accountId : undefined), 0);
    },

    async getMemberCharges(filter) {
      const who = requireRole('family', 'manager');
      const familyId = who.role === 'family' ? who.accountId : filter.familyId;
      return reply(
        db.charges
          .filter((c) => (!familyId || c.familyId === familyId) && (!filter.billingMonth || c.billingMonth === filter.billingMonth))
          .sort((a, b) => (a.lessonAt ?? a.createdAt).localeCompare(b.lessonAt ?? b.createdAt)),
      );
    },

    async markChargesBilled(month, chargeIds) {
      requireRole('manager');
      const ids = new Set(chargeIds);
      const due = db.charges.filter((c) => c.billingMonth === month && c.status === 'pending' && ids.has(c.id));
      for (const c of due) Object.assign(c, { status: 'billed', billedAt: now() });
      notify();
      return reply(due.length);
    },

    async getClubMembers(memberIds) {
      requireRole('manager');
      const ids = new Set(memberIds.map((id) => id.trim().toUpperCase()));
      return reply(db.clubMembers.filter((m) => ids.has(m.memberId.toUpperCase())));
    },

    async searchClubMembers(search) {
      requireRole('manager');
      return reply(clubMemberSearch([...db.clubMembers].sort((a, b) => a.memberId.localeCompare(b.memberId)), search));
    },

    async saveClubMembers(rows, replace) {
      requireRole('manager');
      const clean = rows
        .map((r) => ({ ...r, memberId: r.memberId.trim().toUpperCase(), lastName: r.lastName.trim() }))
        .filter((r) => r.memberId && r.lastName);
      if (!clean.length) throw new Error('Add at least one member with a membership number and last name.');
      for (const r of clean) {
        const existing = db.clubMembers.find((m) => m.memberId === r.memberId);
        const fields = {
          lastName: r.lastName,
          firstName: r.firstName?.trim() || undefined,
          email: r.email?.trim() || undefined,
          status: r.status ?? 'active',
          membershipType: r.membershipType?.trim() || existing?.membershipType,
        };
        if (existing) Object.assign(existing, fields);
        else db.clubMembers.push({ memberId: r.memberId, ...fields, registered: false, addedAt: now() });
      }
      if (replace) {
        const keep = new Set(clean.map((r) => r.memberId));
        for (const m of db.clubMembers) if (!keep.has(m.memberId)) m.status = 'inactive';
      }
      notify();
      return reply(clean.length);
    },

    async setClubMemberStatus(memberId, status) {
      requireRole('manager');
      const m = db.clubMembers.find((x) => x.memberId === memberId);
      if (!m) throw new Error('That member isn’t on the list.');
      m.status = status;
      notify();
    },

    async getTrades() {
      requireRole('instructor', 'manager');
      // Same as the trade_swimmer_levels() database function: the booked swimmers' levels on live trades.
      const levels = (slotId: string) =>
        liveOn(slotId).flatMap((r) => {
          const swimmer = db.swimmers.find((s) => s.id === r.swimmerId);
          return swimmer ? [matchLevel(swimmer)] : [];
        });
      return reply(
        db.trades
          .map((t) => (t.status === 'open' || t.status === 'claimed' ? { ...t, swimmerLevels: levels(t.slotId) } : t))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      );
    },

    async postTrade(input) {
      const who = requireRole('instructor');
      const slot = db.slots.find((s) => s.id === input.slotId);
      if (!slot || slot.instructorId !== who.accountId) throw new Error('You can only trade your own lessons.');
      if (slot.status === 'cancelled') throw new Error('That lesson was cancelled.');
      const live = db.trades.find((t) => t.slotId === slot.id && (t.status === 'open' || t.status === 'claimed'));
      if (live) return reply(live);
      if (!hasDatesAhead(slot)) throw new Error('This lesson has already happened.');
      if ((input.note ?? '').length > 300) throw new Error('Keep the note under 300 characters.');
      const t: ShiftTrade = { id: newId('trd'), slotId: slot.id, fromInstructorId: who.accountId, kind: input.kind, note: input.note?.trim() || undefined, status: 'open', createdAt: now() };
      db.trades.push(t);
      notify();
      return reply(t);
    },

    async claimTrade(tradeId, swapSlotId) {
      const who = requireRole('instructor');
      const t = findTrade(tradeId);
      if (t.status === 'claimed' && t.takenByInstructorId === who.accountId) return reply(t);
      if (t.status !== 'open') throw new Error('Someone already took this one.');
      if (t.fromInstructorId === who.accountId) throw new Error('This is your own lesson.');
      const slot = db.slots.find((s) => s.id === t.slotId)!;
      if (slot.status === 'cancelled') throw new Error('That lesson was cancelled.');
      if (!hasDatesAhead(slot)) throw new Error('That lesson has already happened.');
      if (t.kind === 'swap') {
        const mine = db.slots.find((s) => s.id === swapSlotId);
        if (!mine || mine.instructorId !== who.accountId || mine.status === 'cancelled' || !hasDatesAhead(mine)) {
          throw new Error('Pick one of your own times to swap.');
        }
        checkFreeFor(t.fromInstructorId, mine, [slot.id]);
      }
      // Only a swap frees up one of my own times; a giveaway must fit around everything I teach.
      checkFreeFor(who.accountId, slot, t.kind === 'swap' && swapSlotId ? [swapSlotId] : []);
      // Same level rule as picking up an "any instructor" request: the new
      // instructor must teach every swimmer booked into the lesson (and for a
      // swap, the poster must teach the swimmers in the time they get back).
      const canTeach = (instructorId: string, slotId: string) => {
        const instructor = db.instructors.find((i) => i.id === instructorId);
        return liveOn(slotId).every((r) => {
          const swimmer = db.swimmers.find((s) => s.id === r.swimmerId);
          return !instructor || !swimmer || isEligible(instructor, swimmer);
        });
      };
      if (!canTeach(who.accountId, slot.id)) throw new Error('This swimmer’s level isn’t one you teach.');
      if (t.kind === 'swap' && swapSlotId && !canTeach(t.fromInstructorId, swapSlotId)) {
        throw new Error(`${accountName(t.fromInstructorId)} doesn’t teach the level of the swimmer in that time.`);
      }
      Object.assign(t, { status: 'claimed', takenByInstructorId: who.accountId, swapSlotId, claimedAt: now() });
      pushNotification('managers', 'Trade waiting for approval', `${accountName(who.accountId)} wants to take ${accountName(t.fromInstructorId)}’s lesson on ${shortDay(slot.start)}.`, 'trade');
      pushNotification(t.fromInstructorId, 'Someone took your trade', `${accountName(who.accountId)} took your lesson on ${shortDay(slot.start)}. A manager will approve it.`, 'trade');
      notify();
      return reply(t);
    },

    async decideTrade(tradeId, approve, reason) {
      requireRole('manager');
      const t = findTrade(tradeId);
      if (t.status === (approve ? 'approved' : 'open') && t.decidedAt) return reply(t);
      if (t.status !== 'claimed') throw new Error('Only trades someone took can be approved or denied.');
      const slot = db.slots.find((s) => s.id === t.slotId)!;
      const taker = t.takenByInstructorId!;
      if (approve && slot.status === 'cancelled') throw new Error('That lesson was cancelled, so it can’t be traded. Deny this one.');
      if (approve && !hasDatesAhead(slot)) throw new Error('That lesson has already happened, so it can’t be traded. Deny this one.');
      if (approve) {
        const swap = t.swapSlotId ? db.slots.find((s) => s.id === t.swapSlotId) : undefined;
        // Re-check what claimTrade checked: things may have changed since (same as decide_trade()).
        if (slot.instructorId !== t.fromInstructorId) {
          throw new Error('That lesson has moved to another instructor since it was posted. Deny this one.');
        }
        if (t.swapSlotId && (!swap || swap.status === 'cancelled' || swap.instructorId !== taker)) {
          throw new Error(`The time offered in exchange is no longer ${accountName(taker)}’s to give. Deny this one.`);
        }
        const canTeach = (instructorId: string, slotId: string) => {
          const instructor = db.instructors.find((i) => i.id === instructorId);
          if (!instructor?.active) return false;
          return liveOn(slotId).every((r) => {
            const swimmer = db.swimmers.find((s) => s.id === r.swimmerId);
            return !swimmer || isEligible(instructor, swimmer);
          });
        };
        if (!canTeach(taker, slot.id) || (swap && !canTeach(t.fromInstructorId, swap.id))) {
          throw new Error('One of the instructors no longer teaches the swimmer’s level, or isn’t active. Deny this one.');
        }
        checkFreeFor(taker, slot, swap ? [swap.id] : []);
        if (swap) checkFreeFor(t.fromInstructorId, swap, [slot.id]);
        slot.instructorId = taker;
        for (const r of db.requests) if (r.slotId === slot.id) r.instructorId = taker;
        if (swap) {
          swap.instructorId = t.fromInstructorId;
          for (const r of db.requests) if (r.slotId === swap.id) r.instructorId = t.fromInstructorId;
        }
        Object.assign(t, { status: 'approved', decidedAt: now() });
        // Other posts of these lessons are out of date now: the lesson changed hands.
        const changedHands = [slot.id, ...(swap ? [swap.id] : [])];
        for (const other of db.trades) {
          if (other.id === t.id) continue;
          if (changedHands.includes(other.slotId) && (other.status === 'open' || other.status === 'claimed')) other.status = 'withdrawn';
          else if (other.status === 'claimed' && other.swapSlotId && changedHands.includes(other.swapSlotId)) reopenTrade(other);
        }
        for (const id of [taker, t.fromInstructorId]) {
          pushNotification(id, 'Trade approved', `The lesson on ${shortDay(slot.start)} now belongs to ${accountName(taker)}.`, 'trade');
        }
        // Tell the families whose lesson moved (for a swap, both lessons), once per family.
        // Same text as decide_trade().
        const moved: [Slot, string][] = [[slot, taker], ...(swap ? [[swap, t.fromInstructorId] as [Slot, string]] : [])];
        for (const [s, to] of moved) {
          const live = liveOn(s.id);
          for (const familyId of new Set(live.map((r) => r.familyId))) {
            const names = live
              .filter((r) => r.familyId === familyId)
              .map((r) => db.swimmers.find((w) => w.id === r.swimmerId)?.name.split(' ')[0] ?? 'Your swimmer');
            const what = s.bookingType === 'recurring' ? `weekly lesson (from ${shortDay(s.start)})` : `lesson on ${shortDay(s.start)}`;
            pushNotification(familyId, 'New instructor for your lesson', `${names.join(' and ')}’s ${what} is now with ${accountName(to)}. Same time and place.`, 'request');
          }
        }
      } else {
        if (!reason?.trim()) throw new Error('A denial reason is required.');
        // Back on the board for someone else.
        Object.assign(t, { status: 'open', takenByInstructorId: undefined, swapSlotId: undefined, claimedAt: undefined, denialReason: reason.trim(), decidedAt: now() });
        pushNotification(taker, 'Trade not approved', `The lesson on ${shortDay(slot.start)} stays with ${accountName(t.fromInstructorId)}. Reason: ${reason.trim()}`, 'trade');
        pushNotification(t.fromInstructorId, 'Trade not approved', `A manager didn’t approve ${accountName(taker)} taking your lesson on ${shortDay(slot.start)}. It’s back on the trading board. Reason: ${reason.trim()}`, 'trade');
      }
      notify();
      return reply(t);
    },

    async sosTrade(tradeId) {
      const who = requireRole('instructor', 'manager');
      const t = findTrade(tradeId);
      if (who.role === 'instructor' && t.fromInstructorId !== who.accountId) throw new Error('Only the instructor who posted it, or a manager, can send an SOS.');
      if (t.status !== 'open') throw new Error('Someone already took this lesson.');
      if (t.sosAt && Date.now() - new Date(t.sosAt).getTime() < 60 * 60_000) throw new Error('An SOS already went out in the last hour.');
      const slot = db.slots.find((s) => s.id === t.slotId);
      const when = slot ? new Date(slot.start).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', hour12: true, minute: '2-digit' }) : 'a lesson';
      const others = db.instructors.filter((i) => i.active && i.id !== t.fromInstructorId);
      for (const i of others) {
        pushNotification(i.id, 'SOS: a lesson needs an instructor', `${accountName(t.fromInstructorId)} can’t teach ${when}. Open the trading board to take it.`, 'trade');
      }
      t.sosAt = now();
      notify();
      return reply({ trade: t, notified: others.length });
    },

    async withdrawTrade(tradeId) {
      const who = requireRole('instructor', 'manager');
      const t = findTrade(tradeId);
      if (who.role === 'instructor' && t.fromInstructorId !== who.accountId) throw new Error('Only the instructor who posted it can take it down.');
      if (t.status === 'approved') throw new Error('This trade is already approved.');
      t.status = 'withdrawn';
      notify();
      return reply(t);
    },

    async getNotifications() {
      const who = requireRole('family', 'instructor', 'manager');
      return reply(
        db.notifications
          .filter((n) => n.accountId === who.accountId || (who.role === 'manager' && n.accountId === 'managers'))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        0,
      );
    },

    async markNotificationsRead() {
      const who = requireRole('family', 'instructor', 'manager');
      for (const n of db.notifications) {
        if (!n.readAt && (n.accountId === who.accountId || (who.role === 'manager' && n.accountId === 'managers'))) n.readAt = now();
      }
      notify();
    },

    async getNotes(filter) {
      const who = requireRole('family', 'instructor', 'manager');
      const canRead = (n: Note) => {
        if (who.role === 'manager') return true;
        if (n.authorId === who.accountId) return true;
        if (who.role === 'instructor') return n.kind === 'swimmer-note' || ((n.kind === 'praise' || n.kind === 'feedback') && n.instructorId === who.accountId);
        return false;
      };
      return reply(
        db.notes
          .filter(canRead)
          .filter((n) => (!filter.kind || n.kind === filter.kind) && (!filter.instructorId || n.instructorId === filter.instructorId) && (!filter.familyId || n.familyId === filter.familyId) && (!filter.swimmerId || n.swimmerId === filter.swimmerId))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, filter.limit),
      );
    },

    async getNoteCounts() {
      requireRole('manager');
      const counts: Partial<Record<Note['kind'], number>> = {};
      for (const n of db.notes) counts[n.kind] = (counts[n.kind] ?? 0) + 1;
      return reply(counts);
    },

    async addNote(input) {
      const who = requireRole('family', 'instructor', 'manager');
      const body = input.body.trim();
      if (!body) throw new Error('Write something first.');
      if (body.length > 2000) throw new Error('Keep it under 2,000 characters.');
      const note: Note = { id: newId('note'), kind: input.kind, authorId: who.accountId, authorName: accountName(who.accountId), body, createdAt: now() };
      if (input.kind === 'praise' || input.kind === 'feedback') {
        if (who.role !== 'family') throw new Error('Praise and feedback come from families.');
        if (!db.instructors.some((i) => i.id === input.instructorId)) throw new Error('Pick an instructor.');
        Object.assign(note, { instructorId: input.instructorId, familyId: who.accountId });
        pushNotification(input.instructorId!, input.kind === 'praise' ? 'New praise from a family' : 'New feedback from a family', body.slice(0, 140), 'note');
        pushNotification('managers', `New ${input.kind} for ${accountName(input.instructorId!)}`, body.slice(0, 140), 'note');
      } else if (input.kind === 'family-note') {
        if (who.role === 'family') throw new Error('Only staff can write notes about families.');
        if (!db.families.some((f) => f.id === input.familyId)) throw new Error('Pick a family.');
        note.familyId = input.familyId;
      } else {
        if (who.role === 'family') throw new Error('Only staff can write swimmer notes.');
        const sw = db.swimmers.find((s) => s.id === input.swimmerId);
        if (!sw) throw new Error('Pick a swimmer.');
        Object.assign(note, { swimmerId: sw.id, familyId: sw.familyId });
      }
      db.notes.push(note);
      notify();
      return reply(note);
    },

    getLiveRecordLinks: async () =>
      reply({ message: 'The live Excel link isn’t available with sample data. Use Download Excel instead.' }, 0),

    async getMembershipRules() {
      requireRole('family', 'instructor', 'manager');
      return reply([...rules].sort((a, b) => a.priority - b.priority || a.type.localeCompare(b.type)));
    },

    async saveMembershipRules(next) {
      requireRole('manager');
      rules = cleanRules(next);
      notify();
      return reply(undefined);
    },

    async getWaitlist() {
      requireRole('manager');
      return reply([...db.waitlist].sort((a, b) => a.submittedAt.localeCompare(b.submittedAt)));
    },

    async importWaitlist(rows) {
      requireRole('manager');
      const key = (x: { email?: string; swimmerName: string; submittedAt: string }) =>
        `${(x.email ?? '').toLowerCase()}|${x.swimmerName.trim().toLowerCase()}|${x.submittedAt.slice(0, 16)}`;
      const seen = new Set(db.waitlist.map(key));
      let added = 0;
      for (const r of rows) {
        if (!r.swimmerName?.trim() || !r.parentName?.trim() || seen.has(key(r))) continue;
        seen.add(key(r));
        db.waitlist.push({ ...r, id: newId('wl'), status: 'waiting', updatedAt: now() });
        added += 1;
      }
      notify();
      return reply(added);
    },

    async setWaitlistStatus(entryId, status) {
      requireRole('manager');
      if (!['waiting', 'offered', 'placed', 'removed'].includes(status)) throw new Error('That isn’t a waitlist status.');
      const e = db.waitlist.find((x) => x.id === entryId);
      if (!e) throw new Error('That waitlist entry is gone.');
      Object.assign(e, { status, updatedAt: now() });
      notify();
      return reply(undefined);
    },

    async fetchGoogleFormWaitlist() {
      requireRole('manager');
      throw new Error('The Google Form link works with the shared database. With sample data, paste the responses instead.');
    },

    async getPrograms() {
      requireRole('family', 'instructor', 'manager');
      return reply(
        [...db.programs]
          .sort((a, b) => a.startsOn.localeCompare(b.startsOn))
          .map((p) => ({ ...p, spotsTaken: spotsHeld(p.id), waitlistCount: waitlistOf(p.id).length })),
      );
    },

    async saveProgram(input) {
      requireRole('manager');
      const problem = checkProgram(input);
      if (problem) throw new Error(problem);
      const existing = input.id ? db.programs.find((p) => p.id === input.id) : undefined;
      if (input.id && !existing) throw new Error('That program is gone.');
      const { spotsTaken: _taken, waitlistCount: _waiting, ...fields } = input as typeof input & Partial<GroupProgram>;
      const program: GroupProgram = { ...fields, name: input.name.trim(), id: existing?.id ?? newId('prg'), createdAt: existing?.createdAt ?? now() };
      if (existing) Object.assign(existing, program);
      else db.programs.push(program);
      // More spots: the waitlist moves up for approval.
      moveWaitlistUp(program.id);
      notify();
      return reply(program);
    },

    async getProgramSignups(filter) {
      const who = requireRole('family', 'manager');
      const familyId = who.role === 'family' ? who.accountId : filter.familyId;
      return reply(
        db.programSignups
          .filter((x) => (!familyId || x.familyId === familyId) && (!filter.programId || x.programId === filter.programId))
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
          .map((x) => (x.status === 'waitlisted' ? { ...x, waitlistPosition: waitlistOf(x.programId).indexOf(x) + 1 } : x)),
      );
    },

    async signUpForProgram(programId, swimmerId) {
      const who = requireRole('family');
      const program = db.programs.find((p) => p.id === programId);
      if (!program) throw new Error('That program is gone.');
      if (program.status !== 'open') throw new Error('Signups for this program are closed.');
      const swimmer = db.swimmers.find((x) => x.id === swimmerId && x.familyId === who.accountId);
      if (!swimmer) throw new Error('Pick one of your swimmers.');
      const ageProblem = programAgeProblem(program, swimmer.age);
      if (ageProblem) throw new Error(ageProblem);
      const already = db.programSignups.find((x) => x.programId === programId && x.swimmerId === swimmerId && x.status !== 'cancelled');
      if (already?.status === 'declined') throw new Error(`A manager didn’t approve ${swimmer.name} for this program. Ask the club if anything changed.`);
      if (already) return reply(already);
      requireConfirmedMembership(who.accountId);
      const signup: ProgramSignup = {
        id: newId('psu'),
        programId,
        familyId: who.accountId,
        swimmerId,
        // A free spot is held for the manager to approve; once every spot is taken or held, the waitlist.
        status: spotsHeld(programId) < program.capacity ? 'pending' : 'waitlisted',
        createdAt: now(),
      };
      db.programSignups.push(signup);
      pushNotification(
        'managers',
        signup.status === 'pending' ? 'Group program signup to approve' : 'Group program waitlist',
        signup.status === 'pending'
          ? `${swimmer.name} asked for a spot in ${program.name}. Approve it under Group programs.`
          : `${swimmer.name} joined the waitlist for ${program.name} (it’s full).`,
        'request',
      );
      notify();
      return reply(signup);
    },

    async cancelProgramSignup(signupId) {
      const who = requireRole('family', 'manager');
      const s = db.programSignups.find((x) => x.id === signupId && (who.role === 'manager' || x.familyId === who.accountId));
      if (!s || s.status === 'cancelled') throw new Error('That signup is gone.');
      if (s.status === 'declined') throw new Error('A manager already said no to this signup.');
      setSignupStatus(s, 'cancelled');
      moveWaitlistUp(s.programId);
      notify();
      return reply(undefined);
    },

    async approveProgramSignup(signupId) {
      requireRole('manager');
      const s = db.programSignups.find((x) => x.id === signupId);
      const program = s && db.programs.find((p) => p.id === s.programId);
      if (!s || !program || s.status === 'cancelled') throw new Error('That signup is gone.');
      if (s.status === 'enrolled') return reply(undefined);
      if (s.status === 'declined') throw new Error('This signup was already declined.');
      const enrolled = db.programSignups.filter((x) => x.programId === program.id && x.status === 'enrolled').length;
      // A waiting signup already holds its spot; a waitlisted one needs a free one.
      if (enrolled >= program.capacity || (s.status === 'waitlisted' && spotsHeld(program.id) >= program.capacity)) {
        throw new Error(`${program.name} is full. Add spots to the program, or approve when someone cancels.`);
      }
      setSignupStatus(s, 'enrolled');
      const swimmer = db.swimmers.find((x) => x.id === s.swimmerId)?.name ?? 'Your swimmer';
      pushNotification(s.familyId, `Approved: ${swimmer} in ${program.name}`, `${swimmer} has a spot. ${program.schedule}, starting ${program.startsOn}.`, 'request');
      notify();
      return reply(undefined);
    },

    async declineProgramSignup(signupId, reason) {
      requireRole('manager');
      const s = db.programSignups.find((x) => x.id === signupId);
      const program = s && db.programs.find((p) => p.id === s.programId);
      if (!s || !program || s.status === 'cancelled') throw new Error('That signup is gone.');
      if (s.status === 'declined') return reply(undefined);
      if (s.status === 'enrolled') throw new Error('This swimmer is already signed up. Use Remove to take them out.');
      s.status = 'declined';
      const swimmer = db.swimmers.find((x) => x.id === s.swimmerId)?.name ?? 'Your swimmer';
      pushNotification(s.familyId, `Not approved: ${swimmer} in ${program.name}`, reason?.trim() ? `Reason: ${reason.trim()}` : 'A manager didn’t approve this signup. Ask the club if you have questions.', 'request');
      moveWaitlistUp(program.id);
      notify();
      return reply(undefined);
    },

    async getPointEntries(filter) {
      const who = requireRole('instructor', 'manager');
      const instructorId = who.role === 'instructor' ? who.accountId : filter.instructorId;
      return reply(db.points.filter((p) => !instructorId || p.instructorId === instructorId).sort((a, b) => b.earnedOn.localeCompare(a.earnedOn)));
    },

    async addPointEntry(input) {
      requireRole('manager');
      if (!db.instructors.some((i) => i.id === input.instructorId)) throw new Error('Pick an instructor.');
      const pointsProblem = checkPointEntry(input);
      if (pointsProblem) throw new Error(pointsProblem);
      const entry: PointEntry = { id: newId('pt'), ...input, reason: input.reason.trim(), createdAt: now() };
      db.points.push(entry);
      notify();
      return reply(entry);
    },

    async resetSampleData() {
      requireRole('manager');
      const added = db.instructors.filter((i) => logins.some((l) => l.accountId === i.id) && !sampleInstructors.some((s) => s.id === i.id));
      const signedUp = db.families.filter((f) => logins.some((l) => l.accountId === f.id) && !sampleFamilies.some((s) => s.id === f.id));
      const members = db.clubMembers;
      db = freshData();
      db.instructors.push(...added);
      // Families who signed up keep their account; the member list stays as the manager left it.
      db.families.push(...signedUp.map((f) => ({ ...f, swimmerIds: [] })));
      db.clubMembers = members;
      for (const x of [...db.instructors, ...db.families]) if (photos[x.id]) x.photoUrl = photos[x.id];
      // The brand-new test accounts go back to needing first-time setup.
      for (const l of logins) {
        const sample = TEST_ACCOUNTS.find((a) => a.memberId === l.memberId);
        if (sample?.firstTime) {
          Object.assign(l, { displayName: sample.displayName, needsSetup: true, email: undefined, emailVerified: false });
          delete managers[l.accountId];
        }
      }
      notify();
    },
  };
  return backend;
}
