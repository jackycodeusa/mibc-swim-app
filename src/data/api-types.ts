/**
 * Input and output shapes for the data layer (src/data/api.ts), plus the
 * interface every backend implements. Screens import these from '@/data/api'.
 */
import type {
  BookingType,
  Family,
  Gender,
  Instructor,
  LessonLength,
  Recurrence,
  Request,
  RequestStatus,
  Role,
  SchedulingPath,
  Slot,
  SwimLevel,
  Swimmer,
} from '@/types/booking';

/** Who signed in, and which view the app should open for them. */
export interface SignedInAccount {
  role: Role;
  /** Family id, instructor id, or manager id, depending on role. */
  accountId: string;
  displayName: string;
}

/** Fields a family can edit on their swimmer's details page. */
export type SwimmerDetails = Pick<Swimmer, 'name' | 'pronouns' | 'age' | 'experience'>;

export interface SlotFilter {
  instructorId?: string;
  status?: Slot['status'];
}

export interface NewSlot {
  instructorId: string;
  start: string;
  lengthMinutes: LessonLength;
  bookingType: BookingType;
  recurrence?: Recurrence;
  note?: string;
}

export interface RequestFilter {
  familyId?: string;
  instructorId?: string;
  status?: RequestStatus;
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

/** What a manager fills in to add an instructor who can sign in. */
export interface NewInstructorAccount {
  name: string;
  /** At least 8 characters. The instructor signs in with it. */
  password: string;
  gender?: Gender;
  yearsExperience?: number;
  bio?: string;
  levelsTaught?: SwimLevel[];
  preferredAges?: { min: number; max: number };
}

export interface CreatedInstructorAccount {
  instructorId: string;
  /** The member ID the new instructor signs in with. */
  memberId: string;
}

/** Everything a backend has to provide. Both backends implement this. */
export interface DataBackend {
  signIn(memberId: string, password: string): Promise<SignedInAccount | undefined>;
  signOut(): Promise<void>;

  getInstructors(): Promise<Instructor[]>;
  getInstructor(id: string): Promise<Instructor | undefined>;
  createInstructorAccount(input: NewInstructorAccount): Promise<CreatedInstructorAccount>;

  getFamily(id: string): Promise<Family | undefined>;
  getSwimmers(filter: { familyId?: string }): Promise<Swimmer[]>;
  updateSwimmer(swimmerId: string, details: Partial<SwimmerDetails>): Promise<Swimmer>;

  getSlots(filter: SlotFilter): Promise<Slot[]>;
  createSlot(input: NewSlot): Promise<Slot>;
  cancelSlot(slotId: string): Promise<Slot>;

  getRequests(filter: RequestFilter): Promise<Request[]>;
  createRequest(input: NewRequest): Promise<Request>;
  approveRequest(requestId: string): Promise<Request>;
  denyRequest(requestId: string, reason: string): Promise<Request>;
  confirmRequest(requestId: string): Promise<Request>;

  resetSampleData(): Promise<void>;
}
