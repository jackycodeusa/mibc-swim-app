/**
 * In-memory backend with the fictional sample data. Used when no Supabase
 * project is set in .env. Reloading the app resets everything.
 *
 * It follows the same rules as the database (supabase/schema.sql) so screens
 * behave the same on both: no overlapping slots, one live request per slot,
 * a reason for every denial, and checkout only after approval.
 */
import { capacity, firstClash, occurrences, shortDay } from '@/features/scheduling/series';
import { isEligible } from '@/features/scheduling/matching';
import { checkAvailability, sortWindows } from '@/features/availability/availability';
import { CODE_MINUTES, CODE_TRIES, looksLikeEmail, normalizeEmail } from '@/features/auth/email';
import {
  lessonPriceCents,
  type LessonRecord,
  type ManagerProfile,
  type Offer,
  type Request,
  type RequestStatus,
  type Role,
  type Slot,
  type Voucher,
} from '@/types/booking';

import type { DataBackend, SignedInAccount } from '../api-types';
import {
  sampleFamilies,
  sampleInstructors,
  sampleRequests,
  sampleSlots,
  sampleSwimmers,
} from '../sample-data';
import { TEST_ACCOUNTS, TEST_PASSWORD } from '../test-accounts';

const LIVE: RequestStatus[] = ['pending', 'approved', 'confirmed'];

function freshData() {
  return {
    instructors: structuredClone(sampleInstructors),
    families: structuredClone(sampleFamilies),
    swimmers: structuredClone(sampleSwimmers),
    slots: structuredClone(sampleSlots),
    requests: structuredClone(sampleRequests),
    lessonRecords: [] as LessonRecord[],
    vouchers: [] as Voucher[],
    offers: [] as Offer[],
  };
}


export function createMemoryBackend(notify: () => void): DataBackend {
  let db = freshData();
  /** Profile pictures by account id. Kept when the sample data is reset. */
  const photos: Record<string, string> = {};
  let me: (SignedInAccount & { memberId: string }) | null = null;
  const logins: (SignedInAccount & { memberId: string; password: string; firstTime?: boolean })[] = TEST_ACCOUNTS.map((a) => ({
    ...a,
    password: TEST_PASSWORD,
    needsSetup: !!a.firstTime,
  }));
  /** Managers' own profiles, by account id (mgr-03). Filled in on first sign-in. */
  const managers: Record<string, ManagerProfile> = {};
  /** Emailed codes waiting to be checked, by account id. Sample data never sends real email. */
  const codes: Record<string, { email: string; code: string; expires: number; tries: number }> = {};

  let idCounter = 100;
  const newId = (prefix: string) => `${prefix}-${(idCounter += 1)}`;
  const now = () => new Date().toISOString();

  /** Simulate a network round trip so screens handle loading states. */
  const reply = <T>(value: T, ms = 150): Promise<T> =>
    new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), ms));

  function requireRole(...roles: Role[]) {
    if (!me) throw new Error('Please sign in first.');
    if (!roles.includes(me.role)) throw new Error(`Your account (${me.role}) is not allowed to do that.`);
    return me;
  }

  function findRequest(id: string) {
    const r = db.requests.find((x) => x.id === id);
    if (!r) throw new Error(`Request ${id} not found`);
    return r;
  }

  function setStatus(r: Request, status: RequestStatus, denialReason?: string) {
    r.status = status;
    r.denialReason = denialReason;
    r.updatedAt = now();
    if (status === 'confirmed') {
      r.paidAt = now();
      r.paymentRef = me?.role === 'manager' ? 'manager' : 'sample';
    }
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

  function findOffer(id: string) {
    const o = db.offers.find((x) => x.id === id);
    if (!o) throw new Error(`Offer ${id} not found`);
    return o;
  }

  return {
    async signIn(memberId, password) {
      const login = logins.find((l) => l.memberId === memberId.trim());
      if (!login || login.password !== password) return reply(undefined);
      const { memberId: id, role, accountId, displayName, needsSetup, email, emailVerified } = login;
      me = { memberId: id, role, accountId, displayName, needsSetup, email, emailVerified };
      return reply({ role, accountId, displayName, needsSetup, email, emailVerified });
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
        if (!input.swimmers.length) throw new Error('Add at least one swimmer.');
        if (!input.preferredTimes.length) throw new Error('Add at least one day and time that works for lessons.');
        const timesProblem = checkAvailability(input.preferredTimes);
        if (timesProblem) throw new Error(timesProblem);
        for (const sw of input.swimmers) {
          if (!sw.name.trim()) throw new Error('Every swimmer needs a name.');
          if (!(sw.age >= 1 && sw.age <= 99)) throw new Error(`Enter an age from 1 to 99 for ${sw.name}.`);
        }
        Object.assign(family, {
          guardianName: input.guardianName.trim(),
          email: normalizeEmail(input.email),
          phone: input.phone.trim(),
          memberId: input.memberId.trim() || family.memberId,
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

    async signOut() {
      me = null;
    },

    getInstructors: async () => reply(db.instructors),
    getInstructor: async (id) => reply(db.instructors.find((i) => i.id === id)),

    async createInstructorAccount(input) {
      requireRole('manager');
      if (!input.name.trim()) throw new Error('Enter the instructor’s name.');
      if (input.password.length < 8) throw new Error('The password needs at least 8 characters.');
      const instructorId = newId('ins');
      db.instructors.push({
        id: instructorId,
        name: input.name.trim(),
        gender: input.gender ?? 'unspecified',
        yearsExperience: input.yearsExperience ?? 0,
        bio: input.bio ?? '',
        preferredAges: input.preferredAges ?? { min: 3, max: 17 },
        levelsTaught: input.levelsTaught ?? ['beginner'],
        active: true,
        tier: input.tier ?? 'junior',
      });
      const next = Math.max(...logins.map((l) => Number(l.memberId) || 0)) + 1;
      const memberId = String(next).padStart(2, '0');
      logins.push({
        memberId,
        role: 'instructor',
        accountId: instructorId,
        displayName: input.name.trim(),
        password: input.password,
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

    async getFamilies() {
      const who = requireRole('family', 'instructor', 'manager');
      return reply(db.families.filter((f) => who.role !== 'family' || f.id === who.accountId));
    },

    getSwimmers: async (filter) =>
      reply(db.swimmers.filter((s) => !filter.familyId || s.familyId === filter.familyId)),

    async updateSwimmer(swimmerId, details) {
      const who = requireRole('family', 'manager');
      const swimmer = db.swimmers.find((s) => s.id === swimmerId);
      if (!swimmer) throw new Error(`Swimmer ${swimmerId} not found`);
      if (who.role === 'family' && swimmer.familyId !== who.accountId) {
        throw new Error('You can only edit your own swimmers.');
      }
      Object.assign(swimmer, details);
      notify();
      return reply(swimmer);
    },

    async getSlots(filter) {
      return reply(
        db.slots
          .filter((s) => !filter.instructorId || s.instructorId === filter.instructorId)
          .filter((s) => !filter.status || s.status === filter.status)
          .sort((a, b) => a.start.localeCompare(b.start)),
      );
    },

    async createSlot(input) {
      const who = requireRole('instructor', 'manager');
      if (who.role === 'instructor' && input.instructorId !== who.accountId) {
        throw new Error('Instructors can only open slots for themselves.');
      }
      if (input.bookingType === 'recurring') {
        const r = input.recurrence;
        if (!r?.endDate) throw new Error('A weekly series needs a start and an end date.');
        if (r.endDate < input.start.slice(0, 10)) throw new Error('The end date is before the first lesson.');
      }
      checkInstructorFree(input);
      const slot: Slot = { lessonType: 'private', ...input, id: newId('slot'), status: 'open', createdAt: now() };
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
      for (const r of db.requests) {
        if (r.slotId === slotId && LIVE.includes(r.status)) {
          r.status = 'cancelled';
          r.updatedAt = now();
        }
      }
      slot.status = 'cancelled';
      notify();
      return reply(slot);
    },

    async getRequests(filter) {
      return reply(
        db.requests
          .filter((r) => !filter.familyId || r.familyId === filter.familyId)
          .filter((r) => !filter.instructorId || r.instructorId === filter.instructorId)
          .filter((r) => !filter.status || r.status === filter.status)
          .filter((r) => !filter.openToAny || (r.status === 'pending' && !r.slotId && !r.instructorId))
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
            r.instructorId === input.instructorId,
        );
        if (existing) return reply(existing);
      }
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
      return setStatus(r, 'approved');
    },

    async denyRequest(requestId, reason) {
      requireRole('manager');
      if (!reason.trim()) throw new Error('A denial reason is required.');
      const r = findRequest(requestId);
      if (r.status === 'denied') return reply(r);
      if (r.status !== 'pending' && r.status !== 'approved') {
        throw new Error(`Only pending or approved requests can be denied (this one is ${r.status}).`);
      }
      return setStatus(r, 'denied', reason.trim());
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
      return setStatus(r, 'confirmed');
    },

    async startCheckout(requestId) {
      const request = await this.confirmRequest(requestId);
      return { kind: 'confirmed', request };
    },

    getSettings: async () => reply({ paymentsMode: 'sample' as const }, 0),

    async getLessonRecords(filter) {
      return reply(
        db.lessonRecords
          .filter((x) => !filter.familyId || x.familyId === filter.familyId)
          .filter((x) => !filter.instructorId || x.instructorId === filter.instructorId)
          .filter((x) => !filter.requestId || x.requestId === filter.requestId)
          .sort((a, b) => b.lessonAt.localeCompare(a.lessonAt)),
      );
    },

    async saveLessonRecord(input) {
      const who = requireRole('instructor', 'manager');
      const r = findRequest(input.requestId);
      if (who.role === 'instructor' && r.instructorId !== who.accountId) {
        throw new Error('You can only fill in records for your own lessons.');
      }
      if (r.status !== 'confirmed') {
        throw new Error(`Only booked lessons get a lesson record (this one is ${r.status}).`);
      }
      let x = db.lessonRecords.find((y) => y.requestId === r.id && y.lessonAt === input.lessonAt);
      if (x?.signedAt) throw new Error('This record is already signed, so it can’t be changed.');
      const slot = db.slots.find((s) => s.id === r.slotId);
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
          instructorId: r.instructorId ?? slot?.instructorId,
          lessonAt: input.lessonAt,
          lengthMinutes: r.lengthMinutes,
          lessonType: r.lessonType ?? 'private',
          priceCents: lessonPriceCents(
            db.instructors.find((i) => i.id === (r.instructorId ?? slot?.instructorId))?.tier,
            r.lessonType,
            r.lengthMinutes,
          ),
          ...fields,
        };
        db.lessonRecords.push(x);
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
      const before = o.replies.find((x) => x.swimmerId === swimmerId);
      if (before) return reply(o); // duplicate tap
      if (o.status !== 'open') throw new Error('This offer is closed.');
      let requestId: string | undefined;
      if (slotId) {
        const offered = [...o.slotIds, ...(o.fallbackReleasedAt ? o.fallbackSlotIds : [])];
        if (!offered.includes(slotId)) throw new Error('That time isn’t part of this offer.');
        const slot = db.slots.find((s) => s.id === slotId);
        if (!slot || slot.status !== 'open' || liveOn(slot.id).length >= capacity(slot)) {
          throw new Error('Someone else just took that time. Pick another one.');
        }
        checkSwimmerFree(swimmerId, slot);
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
      return reply(o);
    },

    async withdrawOffer(offerId) {
      requireRole('manager');
      const o = findOffer(offerId);
      o.status = 'closed';
      notify();
      return reply(o);
    },

    getProfilePhotos: async () => reply({ ...photos }, 0),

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
          .sort((a, b) => b.turnedInAt.localeCompare(a.turnedInAt)),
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

    async resetSampleData() {
      requireRole('manager');
      const added = db.instructors.filter((i) => logins.some((l) => l.accountId === i.id) && !sampleInstructors.some((s) => s.id === i.id));
      db = freshData();
      db.instructors.push(...added);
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
}
