/**
 * The data layer. Every screen reads and writes data ONLY through these
 * functions, and the signatures stay the same whichever backend is behind them.
 *
 * Two backends:
 * - Supabase test project, when .env sets EXPO_PUBLIC_SUPABASE_URL and
 *   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Data is saved in the database and
 *   every phone sees the same data live. See docs/backend.md.
 * - In-memory sample data otherwise. Reloading the app resets it.
 *
 * Both enforce the same rules: role checks, no overlapping slots, one live
 * request per slot, a reason for every denial, checkout only after approval.
 */
import type { AppNotification, ClubMember, GroupProgram, MembershipRule, PointEntry, ProgramSignup, WaitlistEntry, MemberCharge, Note, ShiftTrade, Family, Instructor, LessonRecord, ManagerProfile, Offer, Request, Slot, Swimmer, Voucher, NoteKind, Weekday } from '@/types/booking';

import type {
  GroupProgramInput,
  NewPointEntry,
  NewWaitlistEntry,
  AccountSetup,
  AppSettings,
  ClubMemberInput,
  FamilySignUp,
  LiveRecordLinks,
  NewNote,
  NewTrade,
  NoteFilter,
  EmailCodeSent,
  CheckoutStart,
  CreatedInstructorAccount,
  DataBackend,
  DeletedAccount,
  GoogleSyncResult,
  LessonRecordFilter,
  LessonSignature,
  ManagerAccount,
  NewLessonRecord,
  NewInstructorAccount,
  NewOffer,
  NewRequest,
  NewSlot,
  RequestFilter,
  RestoreResult,
  SignedInAccount,
  SlotFilter,
  SwimmerDetails,
  CalendarPage,
  CalendarSearch,
  ClubMemberPage,
  DecidedPage,
  DecidedSearch,
  FamiliesFree,
  FamilyPage,
  FamilySearch,
  ManagerCounts,
  SwimmerFilter,
} from './api-types';
import { createMemoryBackend } from './backends/memory';
import { createSupabaseBackend } from './backends/supabase';
import { supabase } from './supabase-client';
import { TEST_PASSWORD } from './test-accounts';

export type {
  GroupProgramInput,
  NewPointEntry,
  NewWaitlistEntry,
  ClubMemberInput,
  FamilySignUp,
  LiveRecordLinks,
  NewNote,
  NewTrade,
  NoteFilter,
  AccountSetup,
  EmailCodeSent,
  AppSettings,
  CheckoutStart,
  CreatedInstructorAccount,
  DeletedAccount,
  GoogleSyncResult,
  LessonRecordFilter,
  LessonSignature,
  ManagerAccount,
  NewLessonRecord,
  NewInstructorAccount,
  NewOffer,
  NewRequest,
  NewSlot,
  RequestFilter,
  RestoreResult,
  SignedInAccount,
  SlotFilter,
  SwimmerDetails,
  SwimmerSetup,
  CalendarPage,
  CalendarSearch,
  ClubMemberPage,
  DecidedPage,
  DecidedSearch,
  FamiliesFree,
  FamilyPage,
  FamilySearch,
  ManagerCounts,
  SwimmerFilter,
} from './api-types';

// ---- change notifications ----------------------------------------------------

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

/** Called when someone else signs in or the person signs out: forget what was shown to them. */
const accountListeners = new Set<() => void>();
export function onAccountChange(listener: () => void): () => void {
  accountListeners.add(listener);
  return () => accountListeners.delete(listener);
}
const accountChanged = () => accountListeners.forEach((l) => l());

// ---- backend choice ------------------------------------------------------------

const backend: DataBackend = supabase ? createSupabaseBackend(supabase, notify) : createMemoryBackend(notify);

/** Which backend is running: 'supabase' (shared test database) or 'sample' (in memory). */
export const BACKEND: 'supabase' | 'sample' = supabase ? 'supabase' : 'sample';

/**
 * Show the one-tap test account buttons on the login screen, and let a blank
 * password mean the test password. On with sample data (nothing real to
 * protect). With Supabase, only when .env sets EXPO_PUBLIC_SHOW_TEST_ACCOUNTS=1
 * (the shared test project). Leave it unset for the club's real app.
 */
export const SHOW_TEST_ACCOUNTS = BACKEND === 'sample' || process.env.EXPO_PUBLIC_SHOW_TEST_ACCOUNTS === '1';

/**
 * A release build (a published website or store app) with no Supabase keys
 * would quietly run on the made-up sample data, with its one-tap test
 * accounts. Refuse that: the app shows a "not connected" screen instead.
 * `npx expo start` (development) still uses sample data. For a deliberate
 * sample-data demo build, set EXPO_PUBLIC_ALLOW_SAMPLE_DATA=1.
 */
export const SAMPLE_DATA_BLOCKED =
  BACKEND === 'sample' && !__DEV__ && process.env.EXPO_PUBLIC_ALLOW_SAMPLE_DATA !== '1';

/**
 * Duplicate-tap guard: while a write is still in flight, the same call with
 * the same arguments gets the same answer instead of running again.
 * (The database also refuses duplicates, so two phones can't double-book.)
 */
const inFlight = new Map<string, Promise<unknown>>();
function once<T>(name: string, args: unknown[], run: () => Promise<T>): Promise<T> {
  const key = `${name}:${JSON.stringify(args)}`;
  const running = inFlight.get(key);
  if (running) return running as Promise<T>;
  const p = run().finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

// ---- sign-in -----------------------------------------------------------------

/**
 * Sign in with a member ID. Returns the account and its role, or undefined if
 * the member ID or password is wrong. When test accounts are shown
 * (SHOW_TEST_ACCOUNTS), a blank password means TEST_PASSWORD.
 */
export function signIn(memberId: string, password = ''): Promise<SignedInAccount | undefined> {
  const pw = password || (SHOW_TEST_ACCOUNTS ? TEST_PASSWORD : '');
  if (!pw) return Promise.resolve(undefined);
  return once('signIn', [memberId.trim(), pw], () => {
    accountChanged();
    return backend.signIn(memberId, pw);
  });
}

/** End the backend session. The app's signOut() in features/auth calls this. */
export function signOutOfBackend(): Promise<void> {
  accountChanged();
  return backend.signOut();
}

/** Delete the signed-in person's own account. `confirm` must be "DELETE". */
export function deleteMyAccount(confirm: string): Promise<void> {
  return backend.deleteMyAccount(confirm).then(accountChanged);
}

/** Manager: remove a family who left the club (restorable for 30 days). `confirm` must be "REMOVE". */
export function removeFamily(familyId: string, confirm: string): Promise<void> {
  return once('removeFamily', [familyId], () => backend.removeFamily(familyId, confirm));
}

export function confirmFamilyMembership(familyId: string): Promise<void> {
  return once('confirmFamilyMembership', [familyId], () => backend.confirmFamilyMembership(familyId));
}

/** Manager: accounts deleted in the last 30 days (they can still be restored). */
export function getDeletedAccounts(): Promise<DeletedAccount[]> {
  return backend.getDeletedAccounts();
}

/** Manager: restore a deleted account. They sign in again with their member number and old password. */
export function restoreDeletedAccount(id: string): Promise<RestoreResult> {
  return once('restoreDeletedAccount', [id], () => backend.restoreDeletedAccount(id));
}

/** Manager: erase a deleted account now instead of after 30 days. Can't be undone. */
export function eraseDeletedAccount(id: string): Promise<void> {
  return once('eraseDeletedAccount', [id], () => backend.eraseDeletedAccount(id));
}

// ---- first-time setup ----------------------------------------------------------

/**
 * Save what the signed-in person fills in on first sign-in: a family's parent
 * details and swimmers, an instructor's profile and weekly availability, or a
 * manager's profile (plus availability if they teach). Also used to edit it later.
 */
export function completeSetup(input: AccountSetup): Promise<SignedInAccount> {
  return once('completeSetup', [input], () => backend.completeSetup(input));
}

/**
 * Email the signed-in person a 6-digit code to prove the address is theirs.
 * Setup can't be saved until the email is verified.
 */
export function sendEmailCode(email: string): Promise<EmailCodeSent> {
  return once('sendEmailCode', [email], () => backend.sendEmailCode(email));
}

/** Check the emailed code. Returns the account with the email now verified. */
export function verifyEmailCode(email: string, code: string): Promise<SignedInAccount> {
  return once('verifyEmailCode', [email, code], () => backend.verifyEmailCode(email, code));
}

export function getManagerProfile(id: string): Promise<ManagerProfile | undefined> {
  return backend.getManagerProfile(id);
}

/** Manager: everyone with a manager account. */
export function getManagers(): Promise<ManagerAccount[]> {
  return backend.getManagers();
}

/** Manager adds another manager. Returns the member ID they sign in with. */
export function createManagerAccount(name: string, password: string): Promise<{ memberId: string }> {
  return once('createManagerAccount', [name, password], () => backend.createManagerAccount(name, password));
}

// ---- passwords -----------------------------------------------------------------

/** Change my own password. Other devices are signed out. */
export function changeMyPassword(current: string, next: string): Promise<void> {
  return once('changeMyPassword', [current, next], () => backend.changeMyPassword(current, next));
}

/** Manager: give someone else a new password (they forgot theirs). Returns their member ID. */
export function resetAccountPassword(accountId: string, password: string): Promise<{ memberId: string }> {
  return once('resetAccountPassword', [accountId, password], () => backend.resetAccountPassword(accountId, password));
}

/** Signed out: email a reset code, if the member ID has a verified email. The answer is the same either way. */
export function sendPasswordReset(memberId: string): Promise<void> {
  return once('sendPasswordReset', [memberId], () => backend.sendPasswordReset(memberId));
}

/** Signed out: the emailed code and a new password. */
export function finishPasswordReset(memberId: string, code: string, password: string): Promise<void> {
  return once('finishPasswordReset', [memberId, code, password], () => backend.finishPasswordReset(memberId, code, password));
}

// ---- instructors -------------------------------------------------------------

export function getInstructors(): Promise<Instructor[]> {
  return backend.getInstructors();
}

export function getInstructor(id: string): Promise<Instructor | undefined> {
  return backend.getInstructor(id);
}

/** Manager adds an instructor who can sign in. Returns their new member ID. */
export function createInstructorAccount(input: NewInstructorAccount): Promise<CreatedInstructorAccount> {
  return once('createInstructorAccount', [input], () => backend.createInstructorAccount(input));
}

// ---- families & swimmers ---------------------------------------------------

export function getFamily(id: string): Promise<Family | undefined> {
  return backend.getFamily(id);
}

/** Every family. Staff only (a family account sees just its own). */
/** Families by id. Without ids it's every family in the club: only for exports. */
export function getFamilies(filter: { ids?: string[] } = {}): Promise<Family[]> {
  return backend.getFamilies(filter);
}

/** Swimmers by id, family or instructor. With no filter it's every swimmer in the club: only for exports. */
export function getSwimmers(filter: SwimmerFilter = {}): Promise<Swimmer[]> {
  return backend.getSwimmers(filter);
}

export function updateSwimmer(swimmerId: string, details: Partial<SwimmerDetails>): Promise<Swimmer> {
  return once('updateSwimmer', [swimmerId, details], () => backend.updateSwimmer(swimmerId, details));
}

// ---- slots -----------------------------------------------------------------

export function getSlots(filter: SlotFilter = {}): Promise<Slot[]> {
  return backend.getSlots(filter);
}

/** Opens a slot. Fails if it overlaps another live slot for that instructor. */
export function createSlot(input: NewSlot): Promise<Slot> {
  return once('createSlot', [input], () => backend.createSlot(input));
}

/** Withdraws a slot and cancels any live request on it. */
export function cancelSlot(slotId: string): Promise<Slot> {
  return once('cancelSlot', [slotId], () => backend.cancelSlot(slotId));
}

// ---- requests --------------------------------------------------------------

export function getRequests(filter: RequestFilter = {}): Promise<Request[]> {
  return backend.getRequests(filter);
}

/**
 * Family requests a slot (or opens a request to any eligible instructor).
 * Requesting the same slot twice returns the first request.
 */
export function createRequest(input: NewRequest): Promise<Request> {
  return once('createRequest', [input], () => backend.createRequest(input));
}

/** Manager approves a pending request. The family then does checkout. */
export function approveRequest(requestId: string): Promise<Request> {
  return once('approveRequest', [requestId], () => backend.approveRequest(requestId));
}

/** Manager denies a request. A reason is required and is shown to the family. */
export function denyRequest(requestId: string, reason: string): Promise<Request> {
  return once('denyRequest', [requestId, reason], () => backend.denyRequest(requestId, reason));
}

/** Family withdraws its own request that isn't paid for yet, so the time opens up again. */
export function cancelMyRequest(requestId: string): Promise<Request> {
  return once('cancelMyRequest', [requestId], () => backend.cancelMyRequest(requestId));
}

/** Cancel a booked lesson (every date still ahead): the family's own, or any family's for a manager. */
export function cancelBooking(requestId: string): Promise<Request> {
  return once('cancelBooking', [requestId], () => backend.cancelBooking(requestId));
}

/**
 * Sample checkout: the family finishes forms and (test) payment, and the
 * lesson is booked. Only works after a manager approved the request.
 */
export function confirmRequest(requestId: string): Promise<Request> {
  return once('confirmRequest', [requestId], () => backend.confirmRequest(requestId));
}

/**
 * Family taps Pay on an approved request. With Stripe on, this returns the
 * Stripe Checkout page to open; the lesson books when Stripe confirms the
 * payment. In sample mode the lesson is booked right away (no money moves).
 * `returnUrl` is where Stripe sends the family back to when they finish.
 */
export function startCheckout(requestId: string, returnUrl: string): Promise<CheckoutStart> {
  return once('startCheckout', [requestId], () => backend.startCheckout(requestId, returnUrl));
}

/** Club settings, e.g. whether payments are sample, Stripe test mode or live. */
export function getSettings(): Promise<AppSettings> {
  return backend.getSettings();
}

// ---- lesson records (replaces the paper slip) ---------------------------------

export function getLessonRecords(filter: LessonRecordFilter = {}): Promise<LessonRecord[]> {
  return backend.getLessonRecords(filter);
}

/** Instructor fills in (or updates) the record after a lesson. Locked once signed. */
export function saveLessonRecord(input: NewLessonRecord): Promise<LessonRecord> {
  return once('saveLessonRecord', [input], () => backend.saveLessonRecord(input));
}

/** The parent signs a lesson record, on the instructor's phone or in their own app. */
export function signLessonRecord(recordId: string, signature: LessonSignature): Promise<LessonRecord> {
  return once('signLessonRecord', [recordId], () => backend.signLessonRecord(recordId, signature));
}

/**
 * The parent says a signature made on the coach's phone wasn't them. The
 * lesson leaves the coach's voucher until a manager sorts it out.
 */
export function disputeLessonRecord(recordId: string, reason: string): Promise<LessonRecord> {
  return once('disputeLessonRecord', [recordId], () => backend.disputeLessonRecord(recordId, reason));
}

/** The instructor signs their side of the slip. The record is complete once both sides sign. */
export function instructorSignLessonRecord(recordId: string, signature: LessonSignature): Promise<LessonRecord> {
  return once('instructorSignLessonRecord', [recordId], () => backend.instructorSignLessonRecord(recordId, signature));
}

// ---- weekly series, pickups and offers ------------------------------------------

/**
 * Change one date of a weekly series without touching the rest. `date` is the
 * day it normally falls on ("2027-01-20"); `newStart` is the new start time, or
 * null to skip that week. Fails if the new time overlaps another lesson.
 */
export function moveOccurrence(slotId: string, date: string, newStart: string | null): Promise<Slot> {
  return once('moveOccurrence', [slotId, date, newStart], () => backend.moveOccurrence(slotId, date, newStart));
}

/**
 * An instructor picks up a request a family opened to any eligible
 * instructor, by putting it in one of their open times. It still goes to a
 * manager for approval.
 */
export function pickUpRequest(requestId: string, slotId: string): Promise<Request> {
  return once('pickUpRequest', [requestId, slotId], () => backend.pickUpRequest(requestId, slotId));
}

/** Offers a family can answer, an instructor's offers, or (manager) every offer. */
export function getOffers(filter: { familyId?: string; instructorId?: string } = {}): Promise<Offer[]> {
  return backend.getOffers(filter);
}

/** Manager sends times to families: a recurring match, or back-to-back times. */
export function sendOffer(input: NewOffer): Promise<Offer> {
  return once('sendOffer', [input], () => backend.sendOffer(input));
}

/** Manager releases the held-back times on an offer, when the first ones didn't work. */
export function releaseOfferFallback(offerId: string): Promise<Offer> {
  return once('releaseOfferFallback', [offerId], () => backend.releaseOfferFallback(offerId));
}

/**
 * Family accepts one time from an offer (slotId), or declines it (null).
 * Accepting books it as approved; the family then pays. First to accept a time gets it.
 */
export function answerOffer(offerId: string, swimmerId: string, slotId: string | null): Promise<Offer> {
  return once('answerOffer', [offerId, swimmerId, slotId], () => backend.answerOffer(offerId, swimmerId, slotId));
}

/** Manager closes an offer nobody needs any more. */
export function withdrawOffer(offerId: string): Promise<Offer> {
  return once('withdrawOffer', [offerId], () => backend.withdrawOffer(offerId));
}

// ---- profile pictures -----------------------------------------------------------

/** Profile pictures of these accounts, keyed by account id (fam-1, ins-1, mgr-03). */
export function getProfilePhotos(ids: string[]): Promise<Record<string, string>> {
  return backend.getProfilePhotos(ids);
}

/** Set (or remove, with null) the signed-in person's own profile picture. */
export function setMyPhoto(photoUrl: string | null): Promise<void> {
  return once('setMyPhoto', [photoUrl?.length ?? 0, photoUrl?.slice(-32)], () => backend.setMyPhoto(photoUrl));
}

// ---- vouchers (turn-in for pay) ------------------------------------------------

export function getVouchers(filter: { instructorId?: string; limit?: number } = {}): Promise<Voucher[]> {
  return backend.getVouchers(filter);
}

/** Coach turns in every signed lesson not turned in yet. */
export function turnInVoucher(): Promise<Voucher> {
  return once('turnInVoucher', [], () => backend.turnInVoucher());
}

/** Manager approves a turned-in voucher for billing. */
export function approveVoucher(voucherId: string): Promise<Voucher> {
  return once('approveVoucher', [voucherId], () => backend.approveVoucher(voucherId));
}

// ---- Google Calendar and Google Sheet ------------------------------------------

/**
 * Push bookings to the club's Google Calendar and records to the Google Sheet.
 * The Supabase backend already does this by itself after every change, so
 * screens only call it for a manual "Sync now".
 */
export function syncGoogle(): Promise<GoogleSyncResult> {
  return once('syncGoogle', [], () => backend.syncGoogle());
}

// ---- one page at a time --------------------------------------------------------

/** Manager: how much waits on each page, for the menu badges. */
export function getManagerCounts(): Promise<ManagerCounts> {
  return backend.getManagerCounts();
}

/** Staff: the families that match a search, one page, and how many there are. */
export function searchFamilies(search: FamilySearch): Promise<FamilyPage> {
  return backend.searchFamilies(search);
}

/** Instructor: families free on a weekday, the best fit first. */
export function getFamiliesFree(day: Weekday, limit: number): Promise<FamiliesFree> {
  return backend.getFamiliesFree(day, limit);
}

/** Manager: requests already answered, one page of what's ahead and of what's over. */
export function getDecidedRequests(search: DecidedSearch): Promise<DecidedPage> {
  return backend.getDecidedRequests(search);
}

/** Manager: the months with charges on them, newest first. */
export function getBillingMonths(): Promise<string[]> {
  return backend.getBillingMonths();
}

/** Manager: how many notes there are of each kind. */
export function getNoteCounts(): Promise<Partial<Record<NoteKind, number>>> {
  return backend.getNoteCounts();
}

/** How many lesson times each instructor has open that haven't started, by instructor id. */
export function getOpenTimes(): Promise<Record<string, number>> {
  return backend.getOpenTimes();
}

/** Family or manager: what the calendar shows between two dates. */
export function getCalendar(search: CalendarSearch): Promise<CalendarPage> {
  return backend.getCalendar(search);
}

// ---- testing -----------------------------------------------------------------

/** Manager only: put every booking back to the sample data. */
export function resetSampleData(): Promise<void> {
  return once('resetSampleData', [], () => backend.resetSampleData());
}

// ---- remember me and sign-up -----------------------------------------------------

/** Sign back in from the session saved on this device. Undefined when there is none. */
export function restoreSession(): Promise<SignedInAccount | undefined> {
  return once('restoreSession', [], () => backend.restoreSession().catch(() => undefined));
}

/**
 * A family makes their account with the club membership number on their
 * statement and their last name. The number must be on the club's member list
 * and active. Signs them in; they then go through first-time setup.
 */
export function registerFamily(input: FamilySignUp): Promise<SignedInAccount> {
  return once('registerFamily', [input.memberId], () => {
    accountChanged();
    return backend.registerFamily(input);
  });
}

// ---- charge to member account ----------------------------------------------------

/**
 * Family books an approved lesson by charging it to their club member account.
 * It goes on the club's monthly member statement, like other club charges.
 */
export function cancelCheckout(requestId: string): Promise<void> {
  return once('cancelCheckout', [requestId], async () => {
    await backend.cancelCheckout(requestId);
    notify();
  });
}

export function chargeToMemberAccount(requestId: string): Promise<Request> {
  return once('chargeToMemberAccount', [requestId], () => backend.chargeToMemberAccount(requestId));
}

/** Lesson charges on member accounts. A family sees only their own. */
export function getMemberCharges(filter: { familyId?: string; billingMonth?: string } = {}): Promise<MemberCharge[]> {
  return backend.getMemberCharges(filter);
}

/**
 * Manager: these charges of the month (the ones on screen) went out with the
 * club statement. Returns how many. Charges added since aren't touched.
 */
export function markChargesBilled(billingMonth: string, chargeIds: string[]): Promise<number> {
  return once('markChargesBilled', [billingMonth, chargeIds], () => backend.markChargesBilled(billingMonth, chargeIds));
}

// ---- club member list -------------------------------------------------------------

/** Manager: the rows of the club's list with these membership numbers. */
export function getClubMembers(memberIds: string[]): Promise<ClubMember[]> {
  return backend.getClubMembers(memberIds);
}

/** Manager: one page of the club's list, with its totals. */
export function searchClubMembers(search: { query: string; limit: number }): Promise<ClubMemberPage> {
  return backend.searchClubMembers(search);
}

/** Manager: add or update members (from a pasted list or one at a time). Returns how many were saved. */
export function saveClubMembers(rows: ClubMemberInput[], replace = false): Promise<number> {
  return once('saveClubMembers', [rows, replace], () => backend.saveClubMembers(rows, replace));
}

export function setClubMemberStatus(memberId: string, status: ClubMember['status']): Promise<void> {
  return once('setClubMemberStatus', [memberId, status], () => backend.setClubMemberStatus(memberId, status));
}

// ---- instructor trading board -------------------------------------------------------

export function getTrades(): Promise<ShiftTrade[]> {
  return backend.getTrades();
}

/** Instructor puts one of their lessons on the trading board. */
export function postTrade(input: NewTrade): Promise<ShiftTrade> {
  return once('postTrade', [input], () => backend.postTrade(input));
}

/** Another instructor takes it (for a swap, giving one of their own times back). Waits for a manager. */
export function claimTrade(tradeId: string, swapSlotId?: string): Promise<ShiftTrade> {
  return once('claimTrade', [tradeId, swapSlotId], () => backend.claimTrade(tradeId, swapSlotId));
}

/** Manager approves (the lesson moves) or denies (it goes back on the board) a claimed trade. */
export function decideTrade(tradeId: string, approve: boolean, reason?: string): Promise<ShiftTrade> {
  return once('decideTrade', [tradeId, approve], () => backend.decideTrade(tradeId, approve, reason));
}

/** SOS: notify every other instructor that this posted lesson still needs someone. */
export function sosTrade(tradeId: string) {
  return once('sosTrade', [tradeId], () => backend.sosTrade(tradeId));
}

export function withdrawTrade(tradeId: string): Promise<ShiftTrade> {
  return once('withdrawTrade', [tradeId], () => backend.withdrawTrade(tradeId));
}

// ---- notifications ------------------------------------------------------------------

/** The signed-in person's notifications, newest first. */
export function getNotifications(): Promise<AppNotification[]> {
  return backend.getNotifications();
}

export function markNotificationsRead(): Promise<void> {
  return once('markNotificationsRead', [], () => backend.markNotificationsRead());
}

// ---- praise, feedback and staff notes ---------------------------------------------------

/** Notes the signed-in person may read (the database hides the rest). */
export function getNotes(filter: NoteFilter = {}): Promise<Note[]> {
  return backend.getNotes(filter);
}

export function addNote(input: NewNote): Promise<Note> {
  return once('addNote', [input], () => backend.addNote(input));
}

// ---- live records ------------------------------------------------------------------

/** Manager: the live Excel link and the Google Sheet, when they're set up. */
export function getLiveRecordLinks(): Promise<LiveRecordLinks> {
  return backend.getLiveRecordLinks();
}

// ---- waitlist, group programs and instructor points ------------------------------

/** The club's waitlist rules by membership type. */
export function getMembershipRules(): Promise<MembershipRule[]> {
  return backend.getMembershipRules();
}

/** Manager: replace the waitlist rules. */
export function saveMembershipRules(rules: MembershipRule[]): Promise<void> {
  return once('saveMembershipRules', [rules], () => backend.saveMembershipRules(rules));
}

/** Manager: the lesson waitlist (rank it with rankWaitlist() in features/waitlist/rules). */
export function getWaitlist(): Promise<WaitlistEntry[]> {
  return backend.getWaitlist();
}

/** Manager: add waitlist entries. Already imported ones are skipped. Returns how many were new. */
export function importWaitlist(rows: NewWaitlistEntry[]): Promise<number> {
  return once('importWaitlist', [rows], () => backend.importWaitlist(rows));
}

export function setWaitlistStatus(entryId: string, status: WaitlistEntry['status']): Promise<void> {
  return once('setWaitlistStatus', [entryId, status], () => backend.setWaitlistStatus(entryId, status));
}

/** Manager: the Google Form's response sheet, header row first. */
export function fetchGoogleFormWaitlist(): Promise<string[][]> {
  return once('fetchGoogleFormWaitlist', [], () => backend.fetchGoogleFormWaitlist());
}

/** Annual group programs (summer groups, Little Waves, offseason). */
export function getPrograms(): Promise<GroupProgram[]> {
  return backend.getPrograms();
}

/** Manager: add a program, or edit one (with id). */
export function saveProgram(input: GroupProgramInput): Promise<GroupProgram> {
  return once('saveProgram', [input], () => backend.saveProgram(input));
}

export function getProgramSignups(filter: { familyId?: string; programId?: string } = {}): Promise<ProgramSignup[]> {
  return backend.getProgramSignups(filter);
}

/** Family: ask for a spot. A manager approves it; once every spot is taken or held, they go on the waitlist. */
export function signUpForProgram(programId: string, swimmerId: string): Promise<ProgramSignup> {
  return once('signUpForProgram', [programId, swimmerId], () => backend.signUpForProgram(programId, swimmerId));
}

export function cancelProgramSignup(signupId: string): Promise<void> {
  return once('cancelProgramSignup', [signupId], () => backend.cancelProgramSignup(signupId));
}

/** Manager: approve a group program signup (waiting, or waitlisted when a spot is free). */
export function approveProgramSignup(signupId: string): Promise<void> {
  return once('approveProgramSignup', [signupId], () => backend.approveProgramSignup(signupId));
}

/** Manager: say no to a waiting or waitlisted group program signup. */
export function declineProgramSignup(signupId: string, reason?: string): Promise<void> {
  return once('declineProgramSignup', [signupId], () => backend.declineProgramSignup(signupId, reason));
}

/** Points entries: an instructor's own, or everyone's for a manager. */
export function getPointEntries(filter: { instructorId?: string } = {}): Promise<PointEntry[]> {
  return backend.getPointEntries(filter);
}

/** Manager: add points for an instructor (negative to correct). */
export function addPointEntry(input: NewPointEntry): Promise<PointEntry> {
  return once('addPointEntry', [input], () => backend.addPointEntry(input));
}
