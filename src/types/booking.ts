/**
 * Shared booking contract for the Family, Instructor and Manager views.
 *
 * All three roles build against these types. Changes here affect everyone,
 * so the shared-system owner reviews any edit to this file.
 */

/** ISO 8601 date-time string, for example "2027-01-12T16:00:00". */
export type ISODateTime = string;
/** A calendar date, "2027-06-01". */
export type ISODate = string;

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

/**
 * One block of time someone can teach every week, e.g. Tuesdays 15:00 to 18:00.
 * Entered on first sign-in (and editable later from the profile menu).
 */
export interface AvailabilityWindow {
  weekday: Weekday;
  /** 24-hour "HH:mm". */
  from: string;
  /** 24-hour "HH:mm", after `from`. */
  to: string;
}

export interface Recurrence {
  weekday: Weekday;
  /** 24-hour "HH:mm" start time. */
  startTime: string;
  /** First and last lesson dates (inclusive), in Pacific Time. */
  startDate: string;
  endDate?: string;
  /**
   * One-date changes that leave the rest of the series alone. The key is the
   * date the lesson would normally fall on ("2027-01-20"); the value is the new
   * start ("2027-01-21T16:00:00"), or null when that week is skipped.
   */
  exceptions?: Record<string, string | null>;
}

/**
 * Which paper slip (and price list) an instructor uses. Junior instructors use
 * the light blue slip; the Aquatics Director and Coordinator use the white one.
 */
export type InstructorTier = 'junior' | 'director' | 'coordinator';

/** Private = one swimmer. Semi-private = two swimmers share the lesson, priced per person. */
export type LessonType = 'private' | 'semi-private';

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
  /** Sets the price list and which slip they fill out. Junior when unset. */
  tier?: InstructorTier;
  /** Job title printed on the slip, e.g. "Aquatics Director". */
  title?: string;
  /** When they can usually teach each week. */
  availability?: AvailabilityWindow[];
  /** True while a brand-new instructor hasn't finished first-time setup (not stored, worked out when loaded). */
  setupPending?: boolean;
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
  /** Anything the instructor should know: medical, allergies, fears. */
  notes?: string;
  /** Set when the family is already assigned to an instructor. */
  assignedInstructorId?: string;
  onWaitlist: boolean;
}

export interface Family {
  id: string;
  /** The club membership number, e.g. "MIBC-1001". */
  memberId: string;
  guardianName: string;
  email: string;
  phone: string;
  swimmerIds: string[];
  preferredInstructorGender?: Gender;
  /** The family's profile picture (a small data: URL or https URL). */
  photoUrl?: string;
  /** Days and times that usually work for lessons. Matched against instructors' availability. */
  preferredTimes?: AvailabilityWindow[];
  /**
   * False for a family that signed up in the app and is waiting for a manager to
   * confirm the membership: they can finish setup, but can't book or request yet.
   */
  membershipConfirmed: boolean;
}

/** A manager's own profile. Managers who also teach add their weekly availability. */
export interface ManagerProfile {
  id: string;
  name: string;
  /** e.g. "Aquatics Director". */
  title: string;
  email: string;
  phone: string;
  teaches: boolean;
  availability: AvailabilityWindow[];
}

export interface Slot {
  id: string;
  instructorId: string;
  start: ISODateTime;
  lengthMinutes: LessonLength;
  bookingType: BookingType;
  recurrence?: Recurrence;
  status: SlotStatus;
  /** Private (1 swimmer) or semi-private (up to 2 swimmers). Private when unset. */
  lessonType?: LessonType;
  /** Optional note the instructor shows families, e.g. "Good for beginners". */
  note?: string;
  /**
   * Swimmers in it now (live requests), counting other families' too. A family
   * only sees its own requests, so use this for the places left.
   */
  placesTaken?: number;
  createdAt: ISODateTime;
  /** When it last changed, from the database (see scale-200.sql). Unset on sample data. */
  updatedAt?: ISODateTime;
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
  /** Private when unset. */
  lessonType?: LessonType;
  /** For "any eligible instructor" requests: the days and times that work for the family. */
  preferredTimes?: string;
  /** Set when an instructor picked up an "any instructor" request (a manager still approves it). */
  pickedUpAt?: ISODateTime;
  /** Set when the request came from a manager's offer the family accepted. */
  offerId?: string;
  status: RequestStatus;
  /** Required when status is "denied". */
  denialReason?: string;
  /** When the family finished (sample) checkout. Set once status is "confirmed". */
  paidAt?: ISODateTime;
  /** Stripe Checkout session id, or "sample" / "manager" / "member-account" when no card was charged. */
  paymentRef?: string;
  /** How the lesson was paid for. Unset until it is booked. */
  paymentMethod?: PaymentMethod;
  /** What the family paid, in cents. Unset for sample checkout. */
  amountCents?: number;
  /** When a booked lesson was cancelled. Weeks taught before this still get lesson slips. */
  cancelledAt?: ISODateTime;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

/**
 * Lesson prices, from the club's paper slips. One price list is shared with
 * the Stripe Edge Function, so the app and the server always agree.
 */
export { HALF_HOUR_PRICE_CENTS, lessonPriceCents, priceList } from '../../supabase/functions/_shared/prices';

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
  /** Private or semi-private, from the booking. */
  lessonType?: LessonType;
  /** Price per person for this lesson, in cents (from the instructor's tier). */
  priceCents?: number;
  /** The instructor's own signature on the slip. Both signatures complete it. */
  instructorSignedName?: string;
  instructorSignaturePath?: string;
  instructorSignedAt?: ISODateTime;
}

/**
 * A manager's offer of lesson times to families, sent before they ask:
 * - recurring-match: a waitlist swimmer matched to a regular weekly time.
 * - back-to-back: adjacent times offered to several assigned families at once,
 *   so the instructor can stack lessons. Held-back times go out only if the
 *   manager releases them.
 * Accepting books the time as approved (the manager already approved it by
 * sending it), and the family pays to confirm.
 */
export type OfferKind = 'recurring-match' | 'back-to-back';

export interface OfferReply {
  swimmerId: string;
  familyId: string;
  answer: 'accepted' | 'declined';
  /** The time they took, when accepted. */
  slotId?: string;
  requestId?: string;
  at: ISODateTime;
}

export interface Offer {
  id: string;
  kind: OfferKind;
  instructorId: string;
  /** Times offered now. */
  slotIds: string[];
  /** Extra times held back until the manager releases them. */
  fallbackSlotIds: string[];
  fallbackReleasedAt?: ISODateTime;
  /** Who the offer goes to. */
  swimmerIds: string[];
  replies: OfferReply[];
  /** closed = everyone answered, or the manager withdrew it. */
  status: 'open' | 'closed';
  note?: string;
  createdAt: ISODateTime;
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

/**
 * How a booked lesson was paid for:
 * - member-account: added to the family's club member account and billed with
 *   their monthly club statement (the usual way).
 * - card: paid online by card through Stripe.
 * - desk: a manager marked it paid at the front desk (cash or check).
 * - sample: sample checkout while testing, no money moves.
 */
export type PaymentMethod = 'member-account' | 'card' | 'desk' | 'sample';

/** One lesson or group program charged to a family's club member account, waiting for the monthly statement. */
export interface MemberCharge {
  id: string;
  familyId: string;
  /** The club membership number the charge goes on. */
  memberId: string;
  /** The lesson request, or the signup for a group program. */
  requestId: string;
  /** Which lesson this is (one charge per lesson date, so a weekly series is billed month by month). */
  lessonAt?: string;
  amountCents: number;
  /** e.g. "Ellie Morgan, 30-minute private lesson with Coach Rowan Tide, Mon Jan 11". */
  description: string;
  /** The statement it goes on, "YYYY-MM": the month of the lesson. */
  billingMonth: string;
  /** pending = not on a statement yet; billed = sent with the club's statement. */
  status: 'pending' | 'billed';
  createdAt: ISODateTime;
  billedAt?: ISODateTime;
}

/**
 * The club's list of membership numbers. A family can only create an account
 * with a number on this list that is active, and the last name has to match.
 */
export interface ClubMember {
  memberId: string;
  lastName: string;
  firstName?: string;
  email?: string;
  status: 'active' | 'inactive';
  /** The kind of club membership, e.g. "Family" or "Social". Decides how a waitlist entry is handled. */
  membershipType?: string;
  /** True once a family has signed up with this number. */
  registered: boolean;
  addedAt: ISODateTime;
}

/**
 * Instructor trading board, like a shift board. An instructor puts one of
 * their lessons up for trade:
 * - giveaway: any instructor can take it.
 * - swap: the instructor taking it gives one of their own times back.
 * Another instructor claims it, then a manager approves (the lesson moves to
 * them) or denies (it goes back on the board).
 */
export interface ShiftTrade {
  id: string;
  slotId: string;
  fromInstructorId: string;
  kind: 'giveaway' | 'swap';
  note?: string;
  status: 'open' | 'claimed' | 'approved' | 'denied' | 'withdrawn';
  takenByInstructorId?: string;
  /** For a swap: the taker's time that goes to the first instructor. */
  swapSlotId?: string;
  claimedAt?: ISODateTime;
  decidedAt?: ISODateTime;
  denialReason?: string;
  /** When someone last sent an SOS to every instructor about this lesson. */
  sosAt?: ISODateTime;
  createdAt: ISODateTime;
  /**
   * Levels of the swimmers booked into the lesson, for a live trade, so the
   * board can tell an instructor who can't teach it (they may not be able to
   * read the bookings themselves). Read only; not stored on the trade.
   */
  swimmerLevels?: SwimLevel[];
}

/** A message shown under the bell: a decision on a request, a trade, new praise. */
export interface AppNotification {
  id: string;
  /** Who it's for: fam-1, ins-1, or "managers" for every manager. */
  accountId: string;
  title: string;
  body: string;
  /** What it's about, so the app can open it: "request", "trade", "note". */
  kind: 'request' | 'trade' | 'note' | 'payment';
  readAt?: ISODateTime;
  createdAt: ISODateTime;
}

/**
 * Notes and feedback, with who can read them:
 * - praise / feedback: a family about an instructor. The instructor and managers read it.
 * - family-note: an instructor or manager about a family. Managers only.
 * - swimmer-note: staff about a swimmer. Instructors and managers, never the family.
 */
export type NoteKind = 'praise' | 'feedback' | 'family-note' | 'swimmer-note';

export interface Note {
  id: string;
  kind: NoteKind;
  /** Account id of who wrote it (fam-1, ins-1, mgr-03). */
  authorId: string;
  authorName: string;
  instructorId?: string;
  familyId?: string;
  swimmerId?: string;
  body: string;
  createdAt: ISODateTime;
}

/**
 * The club's waitlist rule for one membership type. Lower priority numbers go
 * first; within a priority, whoever signed up first goes first. A type that
 * can't join the waitlist is shown to the manager with the reason.
 * "Non-member" is the rule for numbers not on (or inactive in) the member list.
 */
export interface MembershipRule {
  type: string;
  priority: number;
  canJoinWaitlist: boolean;
  note?: string;
}

/** One entry on the club's lesson waitlist, usually imported from the Google Form. */
export interface WaitlistEntry {
  id: string;
  /** When they filled in the form. Decides the order within a priority. */
  submittedAt: ISODateTime;
  source: 'google-form' | 'manual';
  parentName: string;
  email?: string;
  phone?: string;
  /** The membership number they typed. Checked against the club member list. */
  memberId?: string;
  swimmerName: string;
  swimmerAge?: number;
  /** What the parent said about their level (words from the form). */
  level?: string;
  wants: 'one-time' | 'recurring' | 'either';
  preferredTimes?: string;
  notes?: string;
  /** waiting -> offered -> placed, or removed. */
  status: 'waiting' | 'offered' | 'placed' | 'removed';
  updatedAt: ISODateTime;
}

/** An annual group program: summer group lessons, Little Waves, offseason groups. Signups usually open together in May. */
export interface GroupProgram {
  id: string;
  name: string;
  season: 'summer' | 'school-year' | 'offseason';
  description?: string;
  /** e.g. "Mon and Wed, 4:00 to 4:45 PM". */
  schedule: string;
  startsOn: ISODate;
  endsOn: ISODate;
  minAge?: number;
  maxAge?: number;
  /** Spots. Swimmers asking once they're all taken (or held for approval) go on the program's waitlist. */
  capacity: number;
  priceCents?: number;
  /** Families can sign up only while open. */
  status: 'open' | 'closed';
  createdAt: ISODateTime;
  /** Read only: spots signed up or held for a manager's approval, so families can see when it's full. */
  spotsTaken?: number;
  /** Read only: swimmers on the program's waitlist. */
  waitlistCount?: number;
}

export interface ProgramSignup {
  id: string;
  programId: string;
  familyId: string;
  swimmerId: string;
  /**
   * pending: asked while there was room; holds a spot until a manager approves (enrolled) or declines.
   * waitlisted: asked once every spot was taken or held. When a spot opens, the first one moves to
   * pending for a manager to approve; a manager can also approve one straight in when there's room.
   * declined: a manager said no. cancelled: the family or a manager took it back.
   */
  status: 'pending' | 'enrolled' | 'waitlisted' | 'declined' | 'cancelled';
  /** Read only: 1 for the first swimmer on the waitlist, and so on. Only while waitlisted. */
  waitlistPosition?: number;
  createdAt: ISODateTime;
}

/** Points an instructor earned (or a correction). Balances run June 1 to May 31. */
export interface PointEntry {
  id: string;
  instructorId: string;
  /** Can be negative for a correction. */
  points: number;
  reason: string;
  earnedOn: ISODate;
  createdAt: ISODateTime;
}
