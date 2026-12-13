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
  LessonRecord,
  Voucher,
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

export interface LessonRecordFilter {
  familyId?: string;
  instructorId?: string;
  requestId?: string;
}

/** What the instructor fills in after a lesson. The rest comes from the booking. */
export interface NewLessonRecord {
  requestId: string;
  /** Which lesson this is, e.g. "2027-01-12T16:00:00". */
  lessonAt: string;
  attendance: LessonRecord['attendance'];
  levelWorkedOn: SwimLevel;
  skills: string[];
  notes: string;
}

/** The parent's signature on a lesson record. */
export interface LessonSignature {
  name: string;
  /** SVG path data from the signature pad. */
  path: string;
}

/**
 * What happens when a family taps Pay:
 * - 'redirect': open Stripe Checkout at url; the lesson books when Stripe confirms payment.
 * - 'confirmed': sample checkout, the lesson is booked already.
 */
export type CheckoutStart = { kind: 'redirect'; url: string } | { kind: 'confirmed'; request: Request };

export interface AppSettings {
  /** 'sample' = no money moves; 'stripe-test' / 'stripe-live' = Stripe Checkout. */
  paymentsMode: 'sample' | 'stripe-test' | 'stripe-live';
}

export interface GoogleSyncResult {
  /** false when the Google sync isn't set up (sample data, or no keys yet). */
  configured: boolean;
  calendarEvents?: number;
  sheetRows?: number;
  message?: string;
}

/** Everything a backend has to provide. Both backends implement this. */
export interface DataBackend {
  signIn(memberId: string, password: string): Promise<SignedInAccount | undefined>;
  signOut(): Promise<void>;

  getInstructors(): Promise<Instructor[]>;
  getInstructor(id: string): Promise<Instructor | undefined>;
  createInstructorAccount(input: NewInstructorAccount): Promise<CreatedInstructorAccount>;

  getFamily(id: string): Promise<Family | undefined>;
  getFamilies(): Promise<Family[]>;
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
  startCheckout(requestId: string, returnUrl: string): Promise<CheckoutStart>;
  getSettings(): Promise<AppSettings>;

  getLessonRecords(filter: LessonRecordFilter): Promise<LessonRecord[]>;
  saveLessonRecord(input: NewLessonRecord): Promise<LessonRecord>;
  signLessonRecord(recordId: string, signature: LessonSignature): Promise<LessonRecord>;

  disputeLessonRecord(recordId: string, reason: string): Promise<LessonRecord>;
  getVouchers(filter: { instructorId?: string }): Promise<Voucher[]>;
  turnInVoucher(): Promise<Voucher>;
  approveVoucher(voucherId: string): Promise<Voucher>;

  /** Push bookings to the club's Google Calendar and Google Sheet (if set up). */
  syncGoogle(requestId?: string): Promise<GoogleSyncResult>;

  resetSampleData(): Promise<void>;
}
