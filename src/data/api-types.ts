/**
 * Input and output shapes for the data layer (src/data/api.ts), plus the
 * interface every backend implements. Screens import these from '@/data/api'.
 */
import type {
  AppNotification,
  ClubMember,
  GroupProgram,
  MembershipRule,
  PointEntry,
  ProgramSignup,
  WaitlistEntry,
  MemberCharge,
  Note,
  NoteKind,
  ShiftTrade,
  AvailabilityWindow,
  BookingType,
  Family,
  Gender,
  Instructor,
  LessonLength,
  LessonRecord,
  LessonType,
  InstructorTier,
  ManagerProfile,
  Offer,
  OfferKind,
  Voucher,
  Recurrence,
  Request,
  RequestStatus,
  Role,
  SchedulingPath,
  Slot,
  SwimLevel,
  Swimmer,
  Weekday,
} from '@/types/booking';

/**
 * An account its owner deleted in the last 30 days. A manager can restore it
 * (the person signs in again with their member number and old password) or
 * erase it now. After 30 days it's erased by itself.
 */
export interface DeletedAccount {
  id: string;
  role: Role;
  /** The member number they signed in with. */
  memberId: string;
  /** fam-1, ins-1, mgr-03. */
  accountId: string;
  displayName: string;
  email?: string;
  /** A family's swimmers, by name. */
  swimmers?: string[];
  /** Waiting requests (family) or open time slots (instructor) that deleting cancelled. */
  cancelledRequests: number;
  cancelledSlots: number;
  deletedAt: string;
  /** After this it's erased for good. */
  restoreUntil: string;
  restoredAt?: string;
  restoredBy?: string;
  /** A staff member whose number was taken meanwhile got this new one. */
  restoredMemberId?: string;
  /** Why it can't be restored right now (e.g. the family signed up again). */
  problem?: string;
}

/** What restoring an account brought back. */
export interface RestoreResult {
  role: Role;
  displayName: string;
  /** The member number they sign in with now. */
  memberId: string;
  /** True when a staff member's old number was taken, so they got a new one. */
  newMemberId?: boolean;
  requestsBack: number;
  requestsLost: number;
  slotsBack: number;
  slotsLost: number;
  signupsBack: number;
  signupsLost: number;
}

/** Who signed in, and which view the app should open for them. */
export interface SignedInAccount {
  role: Role;
  /** Family id, instructor id, or manager id, depending on role. */
  accountId: string;
  displayName: string;
  /** The member ID they sign in with. */
  memberId?: string;
  /** True until they finish the first-time setup (their details, swimmers, availability). */
  needsSetup?: boolean;
  /** The email they verified with a code, if any. */
  email?: string;
  emailVerified?: boolean;
}

/**
 * After asking for an email code. `sent` is true when a real email went out.
 * When no email service is set up (sample data, or a test project without
 * one), `testCode` holds the code so it can be shown on screen instead.
 */
export interface EmailCodeSent {
  sent: boolean;
  testCode?: string;
}

/** One swimmer on the family's first-time setup. Has an id when it already exists. */
export interface SwimmerSetup {
  id?: string;
  name: string;
  pronouns?: string;
  age: number;
  parentEstimatedLevel: SwimLevel;
  experience: string;
  goals: string;
  notes: string;
}

/**
 * What each role fills in on first sign-in (and can edit later from the
 * profile menu). Saving it marks the account as set up.
 */
export type AccountSetup =
  | {
      role: 'family';
      guardianName: string;
      email: string;
      phone: string;
      /** Club membership number, shown for reference. Setup keeps the one on the account and ignores this. */
      memberId: string;
      swimmers: SwimmerSetup[];
      /** Days and times that usually work for lessons. */
      preferredTimes: AvailabilityWindow[];
    }
  | {
      role: 'instructor';
      name: string;
      email: string;
      gender: Gender;
      yearsExperience: number;
      bio: string;
      preferredAges: { min: number; max: number };
      levelsTaught: SwimLevel[];
      availability: AvailabilityWindow[];
    }
  | ({ role: 'manager' } & Omit<ManagerProfile, 'id'>);

/** Fields a family can edit on their swimmer's details page. */
export type SwimmerDetails = Pick<Swimmer, 'name' | 'pronouns' | 'age' | 'experience' | 'parentEstimatedLevel' | 'goals' | 'notes'>;

export interface SlotFilter {
  instructorId?: string;
  status?: Slot['status'];
  /** Only these times. */
  ids?: string[];
  /** Only times still ahead (a weekly series counts until its last date). */
  ahead?: boolean;
  /** Only times on this day, "2027-01-12" (a weekly series counts on each of its dates). */
  day?: string;
}

export interface NewSlot {
  instructorId: string;
  start: string;
  lengthMinutes: LessonLength;
  bookingType: BookingType;
  recurrence?: Recurrence;
  /** Private when unset. */
  lessonType?: LessonType;
  note?: string;
}

export interface RequestFilter {
  familyId?: string;
  instructorId?: string;
  status?: RequestStatus;
  /** Only pending requests a family opened to any eligible instructor (not picked up yet). */
  openToAny?: boolean;
  /** Only requests for these times. */
  slotIds?: string[];
  /** Only requests for these swimmers. */
  swimmerIds?: string[];
}

export interface SwimmerFilter {
  familyId?: string;
  /** Only these swimmers. */
  ids?: string[];
  /** Only swimmers this instructor teaches. */
  instructorId?: string;
  /** Only swimmers waiting for a weekly time. */
  onWaitlist?: boolean;
}

// ---- one page at a time ----------------------------------------------------------
// A big club has far more families and bookings than fit on a screen (or in a
// phone). These reads do the counting and searching where the data is.

/** The manager's menu badges: how much waits on each page. */
export interface ManagerCounts {
  pending: number;
  turnedIn: number;
  claimedTrades: number;
  toBill: number;
  newNotes: number;
  programsToApprove: number;
  familiesToConfirm: number;
  restorable: number;
}

export interface FamilySearch {
  query: string;
  /** Only families free that day. */
  day?: Weekday;
  /** How many to return at most. */
  limit: number;
}

/** One page of families, with their swimmers, and how many match in all. */
export interface FamilyPage {
  total: number;
  families: Family[];
  swimmers: Swimmer[];
}

/** Families free on one weekday (the best fit for the instructor first), and how many are free each day. */
export interface FamiliesFree {
  counts: Partial<Record<Weekday, number>>;
  families: Family[];
  swimmers: Swimmer[];
}

export interface DecidedSearch {
  query: string;
  ahead: number;
  over: number;
}

/** Decided requests: a page of what's still ahead (soonest first) and of what's over (newest first). */
export interface DecidedPage {
  /** Whether anything has been decided at all, whatever the search says. */
  any: boolean;
  aheadTotal: number;
  overTotal: number;
  requests: Request[];
  slots: Slot[];
  swimmers: Swimmer[];
}

export interface ClubMemberPage {
  /** Totals for the whole list. */
  total: number;
  active: number;
  registered: number;
  /** How many match the search. */
  matching: number;
  members: ClubMember[];
}

export interface CalendarSearch {
  /** First and last day, "2027-01-12". */
  from: string;
  to: string;
  /** One instructor's times only. */
  instructorId?: string;
  /** How many lessons of each kind to return for a day. The counts cover them all. */
  each: number;
}

/** What a calendar shows between two dates. */
export interface CalendarPage {
  /** The lessons to show: a slot id, or "slot@2027-01-12" for one week of a series. */
  events: string[];
  /** Day, then kind, then how many. */
  counts: Record<string, Partial<Record<'open' | 'pending' | 'approved' | 'booked' | 'cancelled', number>>>;
  /** The first day from today with a lesson. */
  firstUpcoming?: string;
  /** Instructors with something on this calendar, by id. */
  coaches: string[];
  /** Which kinds there are on any day (managers only). */
  kinds?: ('open' | 'pending' | 'approved' | 'booked' | 'cancelled')[];
  slots: Slot[];
  requests: Request[];
  families: Family[];
  swimmers: Swimmer[];
}

export interface NewRequest {
  familyId: string;
  swimmerId: string;
  slotId?: string;
  instructorId?: string;
  path: SchedulingPath;
  bookingType: BookingType;
  lengthMinutes: LessonLength;
  /** Private when unset. Taken from the slot when there is one. */
  lessonType?: LessonType;
  /** For "any instructor" requests: days and times that work. */
  preferredTimes?: string;
}

/** A manager's offer (see Offer in src/types/booking.ts). */
export interface NewOffer {
  kind: OfferKind;
  slotIds: string[];
  fallbackSlotIds?: string[];
  swimmerIds: string[];
  note?: string;
}

/** A manager who can sign in, for the staff list. */
export interface ManagerAccount {
  /** mgr-<member id> */
  accountId: string;
  memberId: string;
  name: string;
  title: string;
  email: string;
  /** Hasn't finished first-time setup yet. */
  needsSetup: boolean;
}

/** What a manager fills in to add an instructor who can sign in. */
export interface NewInstructorAccount {
  name: string;
  /** Optional. Prefills their email in first-time setup (they still verify it). Sample data only for now. */
  email?: string;
  /** At least 8 characters. The instructor signs in with it. */
  password: string;
  gender?: Gender;
  yearsExperience?: number;
  bio?: string;
  levelsTaught?: SwimLevel[];
  preferredAges?: { min: number; max: number };
  /** Junior when unset. Sets the price list and which slip they fill out. */
  tier?: InstructorTier;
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
  /** Only the slips on this voucher. */
  voucherId?: string;
  /** Only slips a manager follows up: not signed 48 hours later, or reported by the parent. */
  toFollowUp?: boolean;
}

/** A slip not signed this long after it was filled out is one to follow up. */
export const UNSIGNED_AFTER_MS = 48 * 3600 * 1000;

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
  /** Families can charge lessons to their club member account (on by default). */
  memberBilling: boolean;
}

/** A family signing up with their club membership number. */
export interface FamilySignUp {
  memberId: string;
  lastName: string;
  /** At least 8 characters. */
  password: string;
}

/** One row of the club's member list, as a manager types or pastes it. */
export interface ClubMemberInput {
  memberId: string;
  lastName: string;
  firstName?: string;
  email?: string;
  status?: ClubMember['status'];
  membershipType?: string;
}

/** One waitlist entry to import (from the Google Form) or add by hand. */
export type NewWaitlistEntry = Omit<WaitlistEntry, 'id' | 'status' | 'updatedAt'>;

/** A group program a manager adds or edits (with id to edit). */
export type GroupProgramInput = Omit<GroupProgram, 'id' | 'createdAt' | 'spotsTaken' | 'waitlistCount'> & { id?: string };

export interface NewPointEntry {
  instructorId: string;
  points: number;
  reason: string;
  earnedOn: string;
}

export interface NewTrade {
  slotId: string;
  kind: ShiftTrade['kind'];
  note?: string;
}

export interface NewNote {
  kind: NoteKind;
  body: string;
  instructorId?: string;
  familyId?: string;
  swimmerId?: string;
}

export interface NoteFilter {
  /** At most this many, newest first. */
  limit?: number;
  kind?: NoteKind;
  instructorId?: string;
  familyId?: string;
  swimmerId?: string;
}

/** Links to the club records that update by themselves. */
export interface LiveRecordLinks {
  /** An .xlsx link Excel can connect to (Data > From Web) and refresh. Managers only. */
  excelUrl?: string;
  /** The club's Google Sheet, when Google sync is set up. */
  googleSheetUrl?: string;
  /** Why there is no link yet, in plain English. */
  message?: string;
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
  /**
   * Delete the signed-in person's own account and personal details (App Store
   * rule 5.1.1(v)). `confirm` must be "DELETE". Signs out when it's done.
   */
  deleteMyAccount(confirm: string): Promise<void>;
  /**
   * Manager: remove a family who left the club, the same way as the family
   * deleting their own account (restorable for 30 days from Deleted accounts).
   * `confirm` must be "REMOVE".
   */
  removeFamily(familyId: string, confirm: string): Promise<void>;
  /** Manager: confirm a new sign-up's club membership, so the family can book. The family is told. */
  confirmFamilyMembership(familyId: string): Promise<void>;
  /** Manager: accounts deleted in the last 30 days, newest first (restored ones too). */
  getDeletedAccounts(): Promise<DeletedAccount[]>;
  /** Manager: bring a deleted account back. */
  restoreDeletedAccount(id: string): Promise<RestoreResult>;
  /** Manager: erase a deleted account now, for good. */
  eraseDeletedAccount(id: string): Promise<void>;

  getInstructors(): Promise<Instructor[]>;
  getInstructor(id: string): Promise<Instructor | undefined>;
  createInstructorAccount(input: NewInstructorAccount): Promise<CreatedInstructorAccount>;

  /** Save the signed-in person's first-time setup. Returns the account, now set up. */
  completeSetup(input: AccountSetup): Promise<SignedInAccount>;
  /** Email the signed-in person a 6-digit code (10 minutes, 5 tries) to prove the address is theirs. */
  sendEmailCode(email: string): Promise<EmailCodeSent>;
  /** Check the code. On success the email is saved as verified and the updated account comes back. */
  verifyEmailCode(email: string, code: string): Promise<SignedInAccount>;
  getManagerProfile(id: string): Promise<ManagerProfile | undefined>;
  /** Manager: everyone with a manager account. */
  getManagers(): Promise<ManagerAccount[]>;
  /** Manager: add another manager. Returns the member ID they sign in with. */
  createManagerAccount(name: string, password: string): Promise<{ memberId: string }>;

  /** Change the signed-in person's password. Their other devices are signed out. */
  changeMyPassword(current: string, next: string): Promise<void>;
  /** Manager: give someone else a new password. They're signed out and told. Returns their member ID. */
  resetAccountPassword(accountId: string, password: string): Promise<{ memberId: string }>;
  /**
   * Signed out: email a reset code to the address on the account. Never says whether the member
   * ID exists. Throws when email isn't set up.
   */
  sendPasswordReset(memberId: string): Promise<void>;
  /** Signed out: the emailed code and a new password. */
  finishPasswordReset(memberId: string, code: string, password: string): Promise<void>;

  getFamily(id: string): Promise<Family | undefined>;
  getFamilies(filter: { ids?: string[] }): Promise<Family[]>;
  getSwimmers(filter: SwimmerFilter): Promise<Swimmer[]>;
  updateSwimmer(swimmerId: string, details: Partial<SwimmerDetails>): Promise<Swimmer>;

  getSlots(filter: SlotFilter): Promise<Slot[]>;
  createSlot(input: NewSlot): Promise<Slot>;
  cancelSlot(slotId: string): Promise<Slot>;

  getRequests(filter: RequestFilter): Promise<Request[]>;
  createRequest(input: NewRequest): Promise<Request>;
  approveRequest(requestId: string): Promise<Request>;
  denyRequest(requestId: string, reason: string): Promise<Request>;
  cancelMyRequest(requestId: string): Promise<Request>;
  /**
   * Cancel a booked lesson (every date still ahead) and open the time again. A family's
   * own booking, or any booking for a manager. Dates less than CANCEL_HOURS away stay
   * charged when the family cancels; never when a manager does.
   */
  cancelBooking(requestId: string): Promise<Request>;
  confirmRequest(requestId: string): Promise<Request>;
  startCheckout(requestId: string, returnUrl: string): Promise<CheckoutStart>;
  /** Close the family's open card payment page for a request, so they can pay another way. */
  cancelCheckout(requestId: string): Promise<void>;
  getSettings(): Promise<AppSettings>;

  getLessonRecords(filter: LessonRecordFilter): Promise<LessonRecord[]>;
  saveLessonRecord(input: NewLessonRecord): Promise<LessonRecord>;
  signLessonRecord(recordId: string, signature: LessonSignature): Promise<LessonRecord>;
  instructorSignLessonRecord(recordId: string, signature: LessonSignature): Promise<LessonRecord>;

  moveOccurrence(slotId: string, date: string, newStart: string | null): Promise<Slot>;
  pickUpRequest(requestId: string, slotId: string): Promise<Request>;

  getOffers(filter: { familyId?: string; instructorId?: string }): Promise<Offer[]>;
  sendOffer(input: NewOffer): Promise<Offer>;
  releaseOfferFallback(offerId: string): Promise<Offer>;
  answerOffer(offerId: string, swimmerId: string, slotId: string | null): Promise<Offer>;
  withdrawOffer(offerId: string): Promise<Offer>;

  /** Profile pictures of these accounts, keyed by account id (fam-1, ins-1, mgr-03). */
  getProfilePhotos(ids: string[]): Promise<Record<string, string>>;
  /** Set (or clear, with null) the signed-in account's own profile picture. */
  setMyPhoto(photoUrl: string | null): Promise<void>;

  disputeLessonRecord(recordId: string, reason: string): Promise<LessonRecord>;
  /** Newest first. */
  getVouchers(filter: { instructorId?: string; limit?: number }): Promise<Voucher[]>;
  turnInVoucher(): Promise<Voucher>;
  approveVoucher(voucherId: string): Promise<Voucher>;

  /** Push bookings to the club's Google Calendar and Google Sheet (if set up). */
  syncGoogle(requestId?: string): Promise<GoogleSyncResult>;

  resetSampleData(): Promise<void>;

  /** Manager: the menu badges. */
  getManagerCounts(): Promise<ManagerCounts>;
  /** Staff: the family directory, one page. */
  searchFamilies(search: FamilySearch): Promise<FamilyPage>;
  /** Instructor: families free on a weekday, one page. */
  getFamiliesFree(day: Weekday, limit: number): Promise<FamiliesFree>;
  /** Manager: decided requests, one page of each part. */
  getDecidedRequests(search: DecidedSearch): Promise<DecidedPage>;
  /** Manager: the club's member list, one page. */
  searchClubMembers(search: { query: string; limit: number }): Promise<ClubMemberPage>;
  /** Manager: the months with charges on them, newest first. */
  getBillingMonths(): Promise<string[]>;
  /** Manager: how many notes there are of each kind. */
  getNoteCounts(): Promise<Partial<Record<NoteKind, number>>>;
  /** How many lesson times each instructor has open that haven't started, by instructor id. */
  getOpenTimes(): Promise<Record<string, number>>;
  /** Family or manager: the calendar between two dates. */
  getCalendar(search: CalendarSearch): Promise<CalendarPage>;

  /** Sign back in from the last session saved on this device (Remember me). */
  restoreSession(): Promise<SignedInAccount | undefined>;
  /** Make a family account from a club membership number on the member list. */
  registerFamily(input: FamilySignUp): Promise<SignedInAccount>;

  /** Book an approved lesson and add it to the family's club member account. */
  chargeToMemberAccount(requestId: string): Promise<Request>;
  getMemberCharges(filter: { familyId?: string; billingMonth?: string }): Promise<MemberCharge[]>;
  /** Manager: mark these charges of a month (the ones on screen) as sent with the club statement. */
  markChargesBilled(billingMonth: string, chargeIds: string[]): Promise<number>;

  /** The rows with these membership numbers. */
  getClubMembers(memberIds: string[]): Promise<ClubMember[]>;
  /** Add or update members. With replace, members not in the list are marked inactive. */
  saveClubMembers(rows: ClubMemberInput[], replace: boolean): Promise<number>;
  setClubMemberStatus(memberId: string, status: ClubMember['status']): Promise<void>;

  getTrades(): Promise<ShiftTrade[]>;
  postTrade(input: NewTrade): Promise<ShiftTrade>;
  claimTrade(tradeId: string, swapSlotId?: string): Promise<ShiftTrade>;
  decideTrade(tradeId: string, approve: boolean, reason?: string): Promise<ShiftTrade>;
  /** SOS: tell every other instructor this open lesson still needs someone. Once an hour. Returns how many were told. */
  sosTrade(tradeId: string): Promise<{ trade: ShiftTrade; notified: number }>;
  withdrawTrade(tradeId: string): Promise<ShiftTrade>;

  getNotifications(): Promise<AppNotification[]>;
  markNotificationsRead(): Promise<void>;

  getNotes(filter: NoteFilter): Promise<Note[]>;
  addNote(input: NewNote): Promise<Note>;

  getLiveRecordLinks(): Promise<LiveRecordLinks>;

  /** The club's waitlist rules by membership type. Anyone signed in can read them. */
  getMembershipRules(): Promise<MembershipRule[]>;
  /** Manager: replace the rules. */
  saveMembershipRules(rules: MembershipRule[]): Promise<void>;

  /** Manager: the lesson waitlist. */
  getWaitlist(): Promise<WaitlistEntry[]>;
  /** Manager: add entries. Ones already there (same email, swimmer and time) are skipped. Returns how many were new. */
  importWaitlist(rows: NewWaitlistEntry[]): Promise<number>;
  setWaitlistStatus(entryId: string, status: WaitlistEntry['status']): Promise<void>;
  /** Manager: read the Google Form's response sheet (header row first). */
  fetchGoogleFormWaitlist(): Promise<string[][]>;

  getPrograms(): Promise<GroupProgram[]>;
  saveProgram(input: GroupProgramInput): Promise<GroupProgram>;
  /** A family's own signups, or every signup for a manager. */
  getProgramSignups(filter: { familyId?: string; programId?: string }): Promise<ProgramSignup[]>;
  /** Family: ask for a spot. Waits for a manager's approval, or goes on the waitlist once every spot is taken or held. */
  signUpForProgram(programId: string, swimmerId: string): Promise<ProgramSignup>;
  /** Family (own) or manager: cancel. The first waitlisted swimmer moves up to wait for approval. */
  cancelProgramSignup(signupId: string): Promise<void>;
  /** Manager: approve a waiting signup, or a waitlisted one when there's a free spot. */
  approveProgramSignup(signupId: string): Promise<void>;
  /** Manager: say no to a waiting or waitlisted signup. The next waitlisted swimmer moves up. */
  declineProgramSignup(signupId: string, reason?: string): Promise<void>;

  /** An instructor's own points, or everyone's for a manager. */
  getPointEntries(filter: { instructorId?: string }): Promise<PointEntry[]>;
  /** Manager: add points (negative to correct). */
  addPointEntry(input: NewPointEntry): Promise<PointEntry>;
}
