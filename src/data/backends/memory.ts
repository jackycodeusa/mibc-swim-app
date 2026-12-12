/**
 * In-memory backend with the fictional sample data. Used when no Supabase
 * project is set in .env. Reloading the app resets everything.
 *
 * It follows the same rules as the database (supabase/schema.sql) so screens
 * behave the same on both: no overlapping slots, one live request per slot,
 * a reason for every denial, and checkout only after approval.
 */
import type { Request, RequestStatus, Role, Slot } from '@/types/booking';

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
    if (status === 'confirmed') r.paidAt = now();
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

    async resetSampleData() {
      requireRole('manager');
      const added = db.instructors.filter((i) => logins.some((l) => l.accountId === i.id) && !sampleInstructors.some((s) => s.id === i.id));
      db = freshData();
      db.instructors.push(...added);
      notify();
    },
  };
}
