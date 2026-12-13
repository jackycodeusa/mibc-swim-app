/**
 * In-memory backend with the fictional sample data. Used when no Supabase
 * project is set in .env. Reloading the app resets everything.
 *
 * It follows the same rules as the database (supabase/schema.sql) so screens
 * behave the same on both: no overlapping slots, one live request per slot,
 * a reason for every denial, and checkout only after approval.
 */
import type { LessonRecord, Request, RequestStatus, Role, Slot, Voucher } from '@/types/booking';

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
  };
}

function minutes(iso: string) {
  return new Date(iso).getTime() / 60000;
}

function overlaps(a: { start: string; lengthMinutes: number }, b: { start: string; lengthMinutes: number }) {
  const a0 = minutes(a.start);
  const b0 = minutes(b.start);
  return a0 < b0 + b.lengthMinutes && b0 < a0 + a.lengthMinutes;
}

export function createMemoryBackend(notify: () => void): DataBackend {
  let db = freshData();
  let me: (SignedInAccount & { memberId: string }) | null = null;
  const logins = TEST_ACCOUNTS.map((a) => ({ ...a, password: TEST_PASSWORD }));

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
    const slot = r.slotId ? db.slots.find((s) => s.id === r.slotId) : undefined;
    if (slot) {
      if ((status === 'denied' || status === 'cancelled') && slot.status === 'pending') slot.status = 'open';
      if (status === 'confirmed') slot.status = 'confirmed';
    }
    notify();
    return reply(r);
  }

  return {
    async signIn(memberId, password) {
      const login = logins.find((l) => l.memberId === memberId.trim());
      if (!login || login.password !== password) return reply(undefined);
      const { memberId: id, role, accountId, displayName } = login;
      me = { memberId: id, role, accountId, displayName };
      return reply({ role, accountId, displayName });
    },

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
      });
      const next = Math.max(...logins.map((l) => Number(l.memberId) || 0)) + 1;
      const memberId = String(next).padStart(2, '0');
      logins.push({
        memberId,
        role: 'instructor',
        accountId: instructorId,
        displayName: input.name.trim(),
        password: input.password,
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
      const clash = db.slots.some(
        (s) => s.instructorId === input.instructorId && s.status !== 'cancelled' && overlaps(s, input),
      );
      if (clash) throw new Error('That time overlaps another slot for this instructor.');
      const slot: Slot = { ...input, id: newId('slot'), status: 'open', createdAt: now() };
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
        if (slot.status !== 'open') throw new Error('That slot is no longer open.');
        const busy = db.requests.some((r) => {
          if (r.swimmerId !== input.swimmerId || !LIVE.includes(r.status)) return false;
          const other = db.slots.find((s) => s.id === r.slotId);
          return !!other && overlaps(other, slot);
        });
        if (busy) throw new Error('This swimmer already has a lesson at that time.');
        slot.status = 'pending';
        instructorId = slot.instructorId;
      }
      const request: Request = {
        ...input,
        instructorId,
        id: newId('req'),
        status: 'pending',
        createdAt: now(),
        updatedAt: now(),
      };
      db.requests.push(request);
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
        (x) => x.instructorId === who.accountId && x.signedAt && !x.disputedAt && !x.voucherId,
      );
      if (ready.length === 0) throw new Error('There are no signed lessons to turn in yet.');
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
      notify();
    },
  };
}
