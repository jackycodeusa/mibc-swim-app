/**
 * Fake data layer. Every screen reads and writes data ONLY through these
 * functions. The shared-system owner will later replace the bodies with calls
 * to the real backend; the signatures stay the same, so screens don't change.
 *
 * Data lives in memory and resets when the app reloads.
 */
import type {
  BookingType,
  Family,
  Instructor,
  LessonLength,
  Recurrence,
  Request,
  RequestStatus,
  Role,
  SchedulingPath,
  Slot,
  Swimmer,
} from '@/types/booking';

import {
  sampleFamilies,
  sampleInstructors,
  sampleRequests,
  sampleSlots,
  sampleSwimmers,
} from './sample-data';

// ---- in-memory store -------------------------------------------------------

const db = {
  instructors: structuredClone(sampleInstructors),
  families: structuredClone(sampleFamilies),
  swimmers: structuredClone(sampleSwimmers),
  slots: structuredClone(sampleSlots),
  requests: structuredClone(sampleRequests),
};

const listeners = new Set<() => void>();
let version = 0;

function notify() {
  version += 1;
  listeners.forEach((l) => l());
}

/** Subscribe to any data change. Returns an unsubscribe function. */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Increments on every change. Used by useData() to know when to re-fetch. */
export function getVersion(): number {
  return version;
}

let idCounter = 100;
function newId(prefix: string) {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

function now() {
  return new Date().toISOString();
}

/** Simulate a network round trip so screens handle loading states from day one. */
function delay<T>(value: T, ms = 150): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), ms));
}

// ---- instructors -------------------------------------------------------------

export function getInstructors(): Promise<Instructor[]> {
  return delay(db.instructors);
}

export function getInstructor(id: string): Promise<Instructor | undefined> {
  return delay(db.instructors.find((i) => i.id === id));
}

// ---- sign-in ---------------------------------------------------------------

/** Who signed in, and which view the app should open for them. */
export interface SignedInAccount {
  role: Role;
  /** Family id, instructor id, or manager id, depending on role. */
  accountId: string;
  displayName: string;
}

/**
 * Test member IDs while there is no real login. The number decides the view:
 * 01 = family (Pat Example), 02 = instructor (Coach Rowan Tide), 03 = manager.
 */
const TEST_MEMBER_IDS: Record<string, { role: Role; accountId: string }> = {
  '01': { role: 'family', accountId: 'fam-1' },
  '02': { role: 'instructor', accountId: 'ins-1' },
  '03': { role: 'manager', accountId: 'mgr-1' },
};

/**
 * Sign in with a member ID. Returns the account and its role, or undefined if
 * the ID isn't known. The real backend will look the member up and return
 * their role with the same signature.
 */
export function signIn(memberId: string): Promise<SignedInAccount | undefined> {
  const match = TEST_MEMBER_IDS[memberId.trim()];
  if (!match) return delay(undefined);
  const { role, accountId } = match;
  let displayName = 'Sample Manager';
  if (role === 'family') displayName = db.families.find((f) => f.id === accountId)?.guardianName ?? accountId;
  if (role === 'instructor') displayName = db.instructors.find((i) => i.id === accountId)?.name ?? accountId;
  return delay({ role, accountId, displayName });
}

// ---- families & swimmers ---------------------------------------------------

export function getFamily(id: string): Promise<Family | undefined> {
  return delay(db.families.find((f) => f.id === id));
}

export function getSwimmers(filter: { familyId?: string } = {}): Promise<Swimmer[]> {
  return delay(db.swimmers.filter((s) => !filter.familyId || s.familyId === filter.familyId));
}

/** Fields a family can edit on their swimmer's details page. */
export type SwimmerDetails = Pick<Swimmer, 'name' | 'pronouns' | 'age' | 'experience'>;

export function updateSwimmer(swimmerId: string, details: Partial<SwimmerDetails>): Promise<Swimmer> {
  const swimmer = db.swimmers.find((s) => s.id === swimmerId);
  if (!swimmer) throw new Error(`Swimmer ${swimmerId} not found`);
  Object.assign(swimmer, details);
  notify();
  return delay(swimmer);
}

// ---- slots -----------------------------------------------------------------

export interface SlotFilter {
  instructorId?: string;
  status?: Slot['status'];
}

export function getSlots(filter: SlotFilter = {}): Promise<Slot[]> {
  const result = db.slots
    .filter((s) => !filter.instructorId || s.instructorId === filter.instructorId)
    .filter((s) => !filter.status || s.status === filter.status)
    .sort((a, b) => a.start.localeCompare(b.start));
  return delay(result);
}

export interface NewSlot {
  instructorId: string;
  start: string;
  lengthMinutes: LessonLength;
  bookingType: BookingType;
  recurrence?: Recurrence;
  note?: string;
}

export function createSlot(input: NewSlot): Promise<Slot> {
  const slot: Slot = { ...input, id: newId('slot'), status: 'open', createdAt: now() };
  db.slots.push(slot);
  notify();
  return delay(slot);
}

export function cancelSlot(slotId: string): Promise<Slot> {
  const slot = db.slots.find((s) => s.id === slotId);
  if (!slot) throw new Error(`Slot ${slotId} not found`);
  slot.status = 'cancelled';
  notify();
  return delay(slot);
}

// ---- requests --------------------------------------------------------------

export interface RequestFilter {
  familyId?: string;
  instructorId?: string;
  status?: RequestStatus;
}

export function getRequests(filter: RequestFilter = {}): Promise<Request[]> {
  const result = db.requests
    .filter((r) => !filter.familyId || r.familyId === filter.familyId)
    .filter((r) => !filter.instructorId || r.instructorId === filter.instructorId)
    .filter((r) => !filter.status || r.status === filter.status)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return delay(result);
}

export interface NewRequest {
  familyId: string;
  swimmerId: string;
  slotId?: string;
  instructorId?: string;
  path: SchedulingPath;
  bookingType: BookingType;
  lengthMinutes: LessonLength;
}

/** Family requests a slot (or opens a request to any eligible instructor). */
export function createRequest(input: NewRequest): Promise<Request> {
  if (input.slotId) {
    const slot = db.slots.find((s) => s.id === input.slotId);
    if (!slot) throw new Error(`Slot ${input.slotId} not found`);
    if (slot.status !== 'open') throw new Error('That slot is no longer open');
    slot.status = 'pending';
    input = { ...input, instructorId: slot.instructorId };
  }
  const request: Request = {
    ...input,
    id: newId('req'),
    status: 'pending',
    createdAt: now(),
    updatedAt: now(),
  };
  db.requests.push(request);
  notify();
  return delay(request);
}

/** Manager approves a request. The family then completes forms and payment. */
export function approveRequest(requestId: string): Promise<Request> {
  return setRequestStatus(requestId, 'approved');
}

/** Manager denies a request. A reason is required and is shown to the family. */
export function denyRequest(requestId: string, reason: string): Promise<Request> {
  if (!reason.trim()) throw new Error('A denial reason is required');
  return setRequestStatus(requestId, 'denied', reason);
}

/** Family finished forms and (test) payment. */
export function confirmRequest(requestId: string): Promise<Request> {
  return setRequestStatus(requestId, 'confirmed');
}

function setRequestStatus(requestId: string, status: RequestStatus, denialReason?: string) {
  const request = db.requests.find((r) => r.id === requestId);
  if (!request) throw new Error(`Request ${requestId} not found`);
  request.status = status;
  request.denialReason = denialReason;
  request.updatedAt = now();

  const slot = request.slotId ? db.slots.find((s) => s.id === request.slotId) : undefined;
  if (slot) {
    if (status === 'denied' || status === 'cancelled') slot.status = 'open';
    if (status === 'confirmed') slot.status = 'confirmed';
  }
  notify();
  return delay(request);
}
