/**
 * Shared booking contract for the Family, Instructor and Manager views.
 *
 * All three roles build against these types. Changes here affect everyone,
 * so the shared-system owner reviews any edit to this file.
 */

/** ISO 8601 date-time string, for example "2027-01-12T16:00:00". */
export type ISODateTime = string;

export type Role = 'family' | 'instructor' | 'manager';

export type LessonLength = 30 | 60;

export type Gender = 'female' | 'male' | 'nonbinary' | 'unspecified';

/** Swim levels the club teaches, from first lessons up to swim-team skills. */
export type SwimLevel = 'beginner' | 'intermediate' | 'advanced' | 'swim-team';

/**
 * Status of a slot an instructor (or a manager) has opened.
 * open      -> anyone eligible can request it
 * pending   -> a request is waiting for manager review
 * confirmed -> a request was approved and the lesson is booked
 * cancelled -> the slot was withdrawn
 */
export type SlotStatus = 'open' | 'pending' | 'confirmed' | 'cancelled';

/**
 * Status of a family's lesson request.
 * pending   -> waiting for a manager
 * approved  -> manager approved; family still has to finish forms and payment
 * denied    -> manager denied (denialReason is required)
 * confirmed -> forms and payment are done; the lesson is on the calendar
 * cancelled -> withdrawn by the family or staff
 */
export type RequestStatus = 'pending' | 'approved' | 'denied' | 'confirmed' | 'cancelled';

/** How the lesson is booked. */
export type BookingType = 'one-time' | 'recurring';

/** The three scheduling paths from the app flow. */
export type SchedulingPath =
  | 'assigned-back-to-back' // family already has an instructor
  | 'waitlist-drop-in' // waitlist family claiming a one-time opening
  | 'waitlist-recurring'; // waitlist family matched to a regular slot

export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface Recurrence {
  weekday: Weekday;
  /** 24-hour "HH:mm" start time. */
  startTime: string;
  /** First and last lesson dates (inclusive). */
  startDate: string;
  endDate?: string;
}

export interface Instructor {
  id: string;
  name: string;
  photoUrl?: string;
  gender: Gender;
  age?: number;
  yearsExperience: number;
  bio: string;
  /** Preferred swimmer age range. */
  preferredAges: { min: number; max: number };
  levelsTaught: SwimLevel[];
  /** false = shown grayed out to families. */
  active: boolean;
}

export interface Swimmer {
  id: string;
  familyId: string;
  name: string;
  /** Optional, e.g. "she/her". Shown to the swimmer's instructor. */
  pronouns?: string;
  photoUrl?: string;
  age: number;
  /** The parent's estimate of the swimmer's level. */
  parentEstimatedLevel: SwimLevel;
  /** An instructor's assessment. Matching uses this ahead of the parent's estimate. */
  assessedLevel?: SwimLevel;
  experience: string;
  goals: string;
  /** Set when the family is already assigned to an instructor. */
  assignedInstructorId?: string;
  onWaitlist: boolean;
}

export interface Family {
  id: string;
  memberId: string;
  guardianName: string;
  email: string;
  phone: string;
  swimmerIds: string[];
  preferredInstructorGender?: Gender;
}

export interface Slot {
  id: string;
  instructorId: string;
  start: ISODateTime;
  lengthMinutes: LessonLength;
  bookingType: BookingType;
  recurrence?: Recurrence;
  status: SlotStatus;
  /** Optional note the instructor shows families, e.g. "Good for beginners". */
  note?: string;
  createdAt: ISODateTime;
}

export interface Request {
  id: string;
  familyId: string;
  swimmerId: string;
  /** The slot being requested. Unset for "any eligible instructor" requests. */
  slotId?: string;
  /** Unset when the family lets any eligible instructor pick it up. */
  instructorId?: string;
  path: SchedulingPath;
  bookingType: BookingType;
  lengthMinutes: LessonLength;
  status: RequestStatus;
  /** Required when status is "denied". */
  denialReason?: string;
  /** When the family finished (sample) checkout. Set once status is "confirmed". */
  paidAt?: ISODateTime;
  /** Stripe Checkout session id, or "sample" / "manager" when no card was charged. */
  paymentRef?: string;
  /** What the family paid, in cents. Unset for sample checkout. */
  amountCents?: number;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

/** Lesson prices in dollars. null = not confirmed by the club yet. */
export const LESSON_PRICES: Record<LessonLength, number | null> = { 30: null, 60: null };

/**
 * Sample prices in cents, used only while LESSON_PRICES is null and payments
 * run in Stripe test mode. The Stripe Edge Function charges the same amounts
 * (LESSON_PRICE_30_CENTS / LESSON_PRICE_60_CENTS), so keep them in step.
 */
export const SAMPLE_PRICES_CENTS: Record<LessonLength, number> = { 30: 3500, 60: 6500 };

/** Did the swimmer come to the lesson? */
export type Attendance = 'attended' | 'no-show';

/** How the parent signed the lesson record. */
export type SignedVia = 'in-person' | 'family-app';

/**
 * The after-lesson record that replaces the paper slip. The instructor fills
 * it in (date, swimmer, level and length are filled in from the booking), and
 * the parent signs to confirm the lesson happened. Signed records are locked.
 */
export interface LessonRecord {
  id: string;
  requestId: string;
  slotId?: string;
  swimmerId: string;
  familyId: string;
  instructorId?: string;
  /** When this lesson took place (one date of a weekly series). */
  lessonAt: ISODateTime;
  lengthMinutes: LessonLength;
  attendance: Attendance;
  levelWorkedOn: SwimLevel;
  /** Skills practised, from LESSON_SKILLS. */
  skills: string[];
  notes: string;
  filledAt: ISODateTime;
  /** The parent's typed name. Set once signed. */
  signedName?: string;
  /** The drawn signature as SVG path data, drawn in a 300 x 120 box. */
  signaturePath?: string;
  signedAt?: ISODateTime;
  signedVia?: SignedVia;
  /** Set when the parent tapped "Not me" on a signature made on the coach's phone. */
  disputedAt?: ISODateTime;
  disputeReason?: string;
  /** The voucher (pay period turn-in) this lesson was turned in on. */
  voucherId?: string;
}

/**
 * The coach's turn-in for a pay period, replacing the stack of signed slips.
 * Holds the signed, undisputed lessons the coach turned in. A manager approves
 * it and sends it to billing.
 */
export interface Voucher {
  id: string;
  instructorId: string;
  recordIds: string[];
  turnedInAt: ISODateTime;
  status: 'turned-in' | 'approved';
  approvedAt?: ISODateTime;
}

/** Skills an instructor can tick on the lesson record. */
export const LESSON_SKILLS = [
  'Water comfort',
  'Bubbles and breath control',
  'Front float',
  'Back float',
  'Kicking',
  'Freestyle arms',
  'Side breathing',
  'Backstroke',
  'Breaststroke',
  'Butterfly',
  'Treading water',
  'Entries and diving',
  'Water safety',
] as const;
