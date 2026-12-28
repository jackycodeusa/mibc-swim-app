/**
 * Supabase backend. Reads come straight from the tables (Row Level Security
 * filters them per account). Every write calls a database function from
 * supabase/schema.sql, which checks the role and the booking rules.
 *
 * Realtime: after sign-in the app listens for changes to the booking tables,
 * so when one phone approves a request, every other phone refreshes.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import { AppState } from 'react-native';

import { addDaysTo } from '@/features/scheduling/series';
import { NO_RESET_EMAIL } from '@/features/auth/email';
import type { AppNotification, ClubMember, GroupProgram, MembershipRule, PointEntry, ProgramSignup, WaitlistEntry, MemberCharge, Note, ShiftTrade, Family, Instructor, LessonRecord, ManagerProfile, Offer, Request, Slot, Swimmer, SwimLevel, Voucher } from '@/types/booking';

import {
  UNSIGNED_AFTER_MS,
  type AppSettings,
  type CalendarPage,
  type CalendarSearch,
  type ClubMemberPage,
  type DataBackend,
  type DeletedAccount,
  type EmailCodeSent,
  type GoogleSyncResult,
  type ManagerAccount,
  type ManagerCounts,
  type RequestFilter,
  type RestoreResult,
  type SignedInAccount,
  type SlotFilter,
} from '../api-types';
import { createIdStore } from '../id-store';
import {
  calendarPage,
  clubMemberSearch,
  decidedRequests,
  familiesFree,
  familySearch,
  managerCounts,
  openTimes,
  requestInList,
  slotInList,
} from '../queries';
import { createReadCache } from '../read-cache';

/** Keep in sync with public.member_email() in supabase/schema.sql. */
export function memberEmail(memberId: string) {
  return `member-${memberId.trim().toLowerCase()}@example.com`;
}

type Row = Record<string, any>;

const opt = <T>(v: T | null | undefined) => (v === null ? undefined : v);

function toInstructor(r: Row): Instructor {
  return {
    id: r.id,
    name: r.name,
    photoUrl: opt(r.photo_url),
    gender: r.gender,
    age: opt(r.age),
    yearsExperience: r.years_experience,
    bio: r.bio,
    preferredAges: { min: r.preferred_age_min, max: r.preferred_age_max },
    levelsTaught: r.levels_taught,
    active: r.active,
    tier: r.tier ?? 'junior',
    title: opt(r.title),
    availability: r.availability ?? [],
  };
}

function toFamily(row: Row): Family {
  return {
    id: row.id,
    memberId: row.member_id,
    guardianName: row.guardian_name,
    email: row.email,
    phone: row.phone,
    swimmerIds: (row.swimmers ?? []).map((s: Row) => s.id),
    preferredInstructorGender: opt(row.preferred_instructor_gender),
    photoUrl: opt(row.photo_url),
    preferredTimes: row.preferred_times ?? [],
    // Databases without launch.sql section 6 have no column yet: every family counts as confirmed.
    membershipConfirmed: row.membership_confirmed !== false,
  };
}

function toSwimmer(r: Row): Swimmer {
  return {
    id: r.id,
    familyId: r.family_id,
    name: r.name,
    pronouns: opt(r.pronouns),
    photoUrl: opt(r.photo_url),
    age: r.age,
    parentEstimatedLevel: r.parent_estimated_level,
    assessedLevel: opt(r.assessed_level),
    experience: r.experience,
    goals: r.goals,
    notes: opt(r.notes),
    assignedInstructorId: opt(r.assigned_instructor_id),
    onWaitlist: r.on_waitlist,
  };
}

function toSlot(r: Row): Slot {
  return {
    id: r.id,
    instructorId: r.instructor_id,
    start: String(r.start_at).slice(0, 19),
    lengthMinutes: r.length_minutes,
    bookingType: r.booking_type,
    recurrence: opt(r.recurrence),
    lessonType: r.lesson_type ?? 'private',
    status: r.status,
    note: opt(r.note),
    placesTaken: typeof r.places_taken === 'number' ? r.places_taken : undefined,
    createdAt: r.created_at,
    updatedAt: opt(r.updated_at),
  };
}

function toRequest(r: Row): Request {
  return {
    id: r.id,
    familyId: r.family_id,
    swimmerId: r.swimmer_id,
    slotId: opt(r.slot_id),
    instructorId: opt(r.instructor_id),
    path: r.path,
    bookingType: r.booking_type,
    lengthMinutes: r.length_minutes,
    lessonType: r.lesson_type ?? 'private',
    preferredTimes: opt(r.preferred_times),
    pickedUpAt: opt(r.picked_up_at),
    offerId: opt(r.offer_id),
    status: r.status,
    denialReason: opt(r.denial_reason),
    paidAt: opt(r.paid_at),
    paymentRef: opt(r.payment_ref),
    paymentMethod: opt(r.payment_method),
    amountCents: opt(r.amount_cents),
    cancelledAt: opt(r.cancelled_at),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function toLessonRecord(r: Row): LessonRecord {
  return {
    id: r.id,
    requestId: r.request_id,
    slotId: opt(r.slot_id),
    swimmerId: r.swimmer_id,
    familyId: r.family_id,
    instructorId: opt(r.instructor_id),
    lessonAt: String(r.lesson_at).slice(0, 19),
    lengthMinutes: r.length_minutes,
    attendance: r.attendance,
    levelWorkedOn: r.level_worked_on,
    skills: r.skills ?? [],
    notes: r.notes,
    filledAt: r.filled_at,
    signedName: opt(r.signed_name),
    signaturePath: opt(r.signature_path),
    signedAt: opt(r.signed_at),
    signedVia: opt(r.signed_via),
    disputedAt: opt(r.disputed_at),
    disputeReason: opt(r.dispute_reason),
    voucherId: opt(r.voucher_id),
    lessonType: r.lesson_type ?? 'private',
    priceCents: opt(r.price_cents),
    instructorSignedName: opt(r.instructor_signed_name),
    instructorSignaturePath: opt(r.instructor_signature_path),
    instructorSignedAt: opt(r.instructor_signed_at),
  };
}

function toOffer(r: Row): Offer {
  return {
    id: r.id,
    kind: r.kind,
    instructorId: r.instructor_id,
    slotIds: r.slot_ids ?? [],
    fallbackSlotIds: r.fallback_slot_ids ?? [],
    fallbackReleasedAt: opt(r.fallback_released_at),
    swimmerIds: r.swimmer_ids ?? [],
    status: r.status,
    note: opt(r.note),
    createdAt: r.created_at,
    replies: ((r.offer_replies ?? []) as Row[])
      .map((x) => ({
        swimmerId: x.swimmer_id,
        familyId: x.family_id,
        answer: x.answer,
        slotId: opt(x.slot_id),
        requestId: opt(x.request_id),
        at: x.at,
      }))
      .sort((a, b) => a.at.localeCompare(b.at)),
  };
}

function toVoucher(r: Row): Voucher {
  return {
    id: r.id,
    instructorId: r.instructor_id,
    recordIds: (r.lesson_records ?? []).map((x: Row) => x.id),
    turnedInAt: r.turned_in_at,
    status: r.status,
    approvedAt: opt(r.approved_at),
  };
}

function toCharge(r: Row): MemberCharge {
  return {
    id: r.id,
    familyId: r.family_id,
    memberId: r.member_id,
    requestId: r.request_id,
    amountCents: r.amount_cents,
    description: r.description,
    billingMonth: r.billing_month,
    status: r.status,
    createdAt: r.created_at,
    billedAt: opt(r.billed_at),
  };
}

function toTrade(r: Row): ShiftTrade {
  return {
    id: r.id,
    slotId: r.slot_id,
    fromInstructorId: r.from_instructor_id,
    kind: r.kind,
    note: opt(r.note),
    status: r.status,
    takenByInstructorId: opt(r.taken_by_instructor_id),
    swapSlotId: opt(r.swap_slot_id),
    claimedAt: opt(r.claimed_at),
    decidedAt: opt(r.decided_at),
    denialReason: opt(r.denial_reason),
    sosAt: opt(r.sos_at),
    createdAt: r.created_at,
  };
}

function toNotification(r: Row): AppNotification {
  return {
    id: r.id,
    accountId: r.account_id,
    title: r.title,
    body: r.body,
    kind: r.kind,
    readAt: opt(r.read_at),
    createdAt: r.created_at,
  };
}

function toNote(r: Row): Note {
  return {
    id: r.id,
    kind: r.kind,
    authorId: r.author_id,
    authorName: r.author_name,
    instructorId: opt(r.instructor_id),
    familyId: opt(r.family_id),
    swimmerId: opt(r.swimmer_id),
    body: r.body,
    createdAt: r.created_at,
  };
}

/** Plain-English message from an Edge Function error (its JSON body says what went wrong). */
async function functionError(error: any): Promise<Error> {
  try {
    const body = await error?.context?.json?.();
    if (body?.error) return new Error(body.error);
  } catch {
    // not JSON
  }
  return new Error(error?.message ?? 'Something went wrong. Please try again.');
}

/** The shared test database is older than this app version (a new table or function is missing). */
function isOutdatedDatabase(error: { message: string; code?: string }) {
  return (
    error.code === 'PGRST202' || // function missing
    error.code === 'PGRST205' || // table missing
    error.code === '42P01' ||
    /could not find the (table|function)|does not exist/i.test(error.message)
  );
}

/** What people see. The fix for whoever runs the database goes to the console only. */
const UPDATE_DATABASE = "This part of the app isn't available right now. Please try again later, or contact the club.";
const UPDATE_DATABASE_HINT =
  'The database is older than this app version. In Supabase, open SQL Editor and run supabase/team-features.sql and supabase/launch.sql (they keep all the data).';

/** Database errors carry a plain-English message from schema.sql. */
function check<T>(result: { data: T | null; error: { message: string; code?: string } | null }): T {
  if (result.error) {
    if (isOutdatedDatabase(result.error)) {
      console.warn(`${UPDATE_DATABASE_HINT} (${result.error.message})`);
      throw new Error(UPDATE_DATABASE);
    }
    throw new Error(result.error.message);
  }
  return result.data as T;
}

/** Supabase returns at most 1,000 rows per request: read every page. */
const PAGE = 1000;
/** Pages asked for at the same time once a list turns out to be long. */
const PAGES_AT_ONCE = 4;
async function allPages(query: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: any }>): Promise<Row[]> {
  const page = async (n: number) => check(await query(n * PAGE, n * PAGE + PAGE - 1)) ?? [];
  const rows = await page(0);
  if (rows.length < PAGE) return rows;
  const all = [...rows];
  for (let n = 1, more = true; more; n += PAGES_AT_ONCE) {
    const pages = await Promise.all(Array.from({ length: PAGES_AT_ONCE }, (_, i) => page(n + i)));
    for (const p of pages) for (const row of p) all.push(row);
    more = pages[pages.length - 1].length === PAGE;
  }
  // A row added while the pages were coming in moves the others along: the same one can arrive twice.
  return [...new Map(all.map((r) => [r.id ?? r.trade_id, r])).values()];
}

/** The first `limit` rows, newest first as the query has them, or all of them. */
const firstRows = async (limit: number | undefined, query: Parameters<typeof allPages>[0]) =>
  limit && limit <= PAGE ? (check(await query(0, limit - 1)) ?? []) : (await allPages(query)).slice(0, limit);

/** Ids go in the address, which can't be endless: ask in parts, a few at a time. */
const IDS_AT_ONCE = 100;
async function inParts(ids: readonly string[], load: (part: string[]) => Promise<Row[]>): Promise<Row[]> {
  const parts: string[][] = [];
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += IDS_AT_ONCE) parts.push(unique.slice(i, i + IDS_AT_ONCE));
  const out: Row[] = [];
  for (let i = 0; i < parts.length; i += 6) {
    for (const rows of await Promise.all(parts.slice(i, i + 6).map(load))) for (const row of rows) out.push(row);
  }
  return out;
}

/** The sign-in itself is bad (expired or revoked), not just a network or database hiccup. */
function isAuthError(result: { error: { message: string; code?: string } | null; status?: number }) {
  return (
    result.status === 401 ||
    result.error?.code === 'PGRST301' ||
    result.error?.code === 'PGRST302' ||
    /jwt|token is expired|invalid claim/i.test(result.error?.message ?? '')
  );
}

// ---- live changes ----------------------------------------------------------------

/** Changes everyone listens to. One booking reaches every open app, so families catch up spread over a few seconds. */
const SHARED_TABLES = ['slots', 'instructors', 'offers'];

/**
 * What each role listens to. A family only listens to its own rows (the filter
 * runs before the database checks who may read a change), so another family's
 * booking doesn't cost a check and a message for each of 200 people. Staff
 * see changes to everything they may read.
 */
function liveTables(role: SignedInAccount['role'], accountId: string): { table: string; filter?: string }[] {
  if (role !== 'family') {
    return [
      ...SHARED_TABLES,
      'families',
      'swimmers',
      'requests',
      'lesson_records',
      'vouchers',
      'offer_replies',
      'account_photos',
      'manager_profiles',
      'member_charges',
      'shift_trades',
      'notifications',
      'notes',
    ].map((table) => ({ table }));
  }
  const own = `family_id=eq.${accountId}`;
  return [
    ...SHARED_TABLES.map((table) => ({ table })),
    { table: 'families', filter: `id=eq.${accountId}` },
    { table: 'swimmers', filter: own },
    { table: 'requests', filter: own },
    { table: 'lesson_records', filter: own },
    { table: 'offer_replies', filter: own },
    { table: 'member_charges', filter: own },
    { table: 'notifications', filter: `account_id=eq.${accountId}` },
    { table: 'notes', filter: `author_id=eq.${accountId}` },
  ];
}

/**
 * Which tables each read depends on: it's asked for again only when one of
 * them changed. Lists of slots and requests are corrected in place when a row
 * changes (see patchRow), so reads that only look at requests on the side
 * depend on 'requests+' instead.
 *
 * What an instructor may read about a family depends on their bookings, so for
 * them those tables count too (INSTRUCTOR_READS).
 */
const WORKS_WITH = ['requests+', 'lesson_records', 'offers', 'shift_trades'];
const READS = {
  getManagerCounts: ['summary'],
  searchFamilies: ['families', 'swimmers'],
  getFamiliesFree: ['families', 'swimmers'],
  getDecidedRequests: ['summary'],
  getBillingMonths: ['member_charges'],
  getNoteCounts: ['notes'],
  getOpenTimes: ['calendar'],
  getCalendar: ['calendar'],
  getInstructors: ['instructors'],
  getInstructor: ['instructors'],
  getManagerProfile: ['manager_profiles'],
  getFamily: ['families', 'swimmers'],
  getFamilies: ['families', 'swimmers'],
  getSwimmers: ['swimmers'],
  getSlots: ['slots'],
  getRequests: ['requests'],
  getLessonRecords: ['lesson_records'],
  getVouchers: ['vouchers', 'lesson_records'],
  getOffers: ['offers', 'offer_replies', 'swimmers'],
  getMemberCharges: ['member_charges'],
  getTrades: ['shift_trades', 'requests+', 'swimmers'],
  getNotifications: ['notifications'],
  getNotes: ['notes'],
  getProfilePhotos: ['account_photos'],
} satisfies Partial<Record<keyof DataBackend, string[]>>;

const INSTRUCTOR_READS: Partial<Record<keyof typeof READS, string[]>> = {
  getFamily: [...READS.getFamily, ...WORKS_WITH],
  getFamilies: [...READS.getFamilies, ...WORKS_WITH],
  searchFamilies: [...READS.searchFamilies, ...WORKS_WITH],
  getFamiliesFree: [...READS.getFamiliesFree, ...WORKS_WITH],
  getSwimmers: [...READS.getSwimmers, ...WORKS_WITH],
};

/**
 * Counts, the decided requests and the calendar are worked out by the database
 * from many rows, so they're read again a little after a change (in ms), not
 * at every one: a busy club has a booking every second. What this person saves
 * themselves shows right away, and so do a family's own bookings.
 */
const WORKED_OUT: Record<'summary' | 'calendar', Partial<Record<SignedInAccount['role'], number>>> = {
  summary: { manager: 5_000 },
  calendar: { manager: 3_000, family: 10_000 },
};

/** Supabase can't tell a family that one of its charges was taken off, so a change to its bookings counts. */
const FAMILY_READS: Partial<Record<keyof typeof READS, string[]>> = {
  getMemberCharges: [...READS.getMemberCharges, 'requests', 'requests+'],
};

/** What a booking, a slip or an offer can change besides the slots and requests themselves. Pictures and instructor profiles stay as they were. */
const BOOKING_TABLES = [
  'summary',
  'calendar',
  'slots+',
  'requests+',
  'lesson_records',
  'vouchers',
  'offers',
  'offer_replies',
  'member_charges',
  'shift_trades',
  'notifications',
  'notes',
];
const BOOKING_WRITES = new Set([
  'create_request',
  'cancel_my_request',
  'cancel_booking',
  'approve_request',
  'deny_request',
  'confirm_request',
  'charge_to_member_account',
  'create_slot',
  'cancel_slot',
  'move_occurrence',
  'pick_up_request',
  'send_offer',
  'release_offer_fallback',
  'answer_offer',
  'withdraw_offer',
  'save_lesson_record',
  'sign_lesson_record',
  'instructor_sign_lesson_record',
  'dispute_lesson_record',
  'add_note',
]);

/** Reads from tables that send no live changes. Most changes to them come with a notification. */
const READS_NOT_LIVE = [
  'getSettings',
  'getClubMembers',
  'searchClubMembers',
  'getDeletedAccounts',
  'getManagers',
  'getMembershipRules',
  'getWaitlist',
  'getPrograms',
  'getProgramSignups',
  'getPointEntries',
  'getLiveRecordLinks',
] satisfies (keyof DataBackend)[];

const SECONDS = 1000;
/** How long an answer is reused when no change arrives: long while live changes work, short otherwise. */
const LIVE_MAX_AGE = 600 * SECONDS;
const NOT_LIVE_MAX_AGE = 30 * SECONDS;
/**
 * Live messages can go missing: the connection drops, or Supabase leaves some
 * out when too many are sent at once. So the app also asks "what changed since
 * I last asked?" this often. That answer is only a few rows.
 */
const CATCH_UP_EVERY = 45 * SECONDS;
/**
 * Every so many of those, the other lists are read again too. While live changes
 * are cut off (too many people for the Supabase plan) that's no sooner: everyone
 * asking for everything at once is what would keep the server busy.
 */
const FULL_CHECK = 3;
/** The other lists: what a missed message could leave out of date, without the pictures. */
const OTHER_TABLES = ['summary', 'calendar', 'families', 'swimmers', 'lesson_records', 'vouchers', 'offers', 'offer_replies', 'member_charges', 'shift_trades', 'notifications', 'notes'];
/** A change can show up a little after the time written on it, so look back this much further. */
const LOOK_BACK = 15 * SECONDS;

/** Put a changed item in its place in a sorted list, or take it out. */
function placeInList<T extends { id: string }>(list: T[], id: string, item: T | undefined, order: (a: T, b: T) => number): T[] {
  const rest = list.filter((x) => x.id !== id);
  if (!item) return rest;
  const at = rest.findIndex((x) => order(item, x) < 0);
  rest.splice(at < 0 ? rest.length : at, 0, item);
  return rest;
}

/** A live change writes times like "2026-12-22 03:21:42+00"; the app expects "2026-12-22T03:21:42+00:00". */
function isoTimes(row: Row): Row {
  const out = { ...row };
  for (const [k, v] of Object.entries(row)) {
    if (k.endsWith('_at') && typeof v === 'string') out[k] = v.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00');
  }
  return out;
}

const bySlotTime = (a: Slot, b: Slot) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id);
const newestFirst = (a: Request, b: Request) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);
const latest = (rows: Row[]) =>
  rows.reduce<string | undefined>((max, r) => (r.updated_at && (!max || r.updated_at > max) ? r.updated_at : max), undefined);

export function createSupabaseBackend(supabase: SupabaseClient, notify: () => void): DataBackend {
  /** The signed-in account's role, set by loadAccount(). */
  let myRole: SignedInAccount['role'] | undefined;
  /** The signed-in account's id (fam-1, ins-1, mgr-03). */
  let myAccountId = '';

  const cache = createReadCache();
  /** Whether live changes are arriving. */
  let live = false;

  // Single rows by id. A row that didn't change isn't asked for again when a list is.
  const swimmerStore = createIdStore<Swimmer>(async (ids) => {
    // Instructors get other families' swimmers without the notes, which a read rule can't do for one column.
    if (myRole === 'instructor') {
      const people = await workedOut<{ swimmers: Row[] }>('instructor_people', { p_swimmer_ids: ids });
      return people ? people.swimmers.map(toSwimmer) : (await backend.getSwimmers({})).filter((x) => ids.includes(x.id));
    }
    return (check(await supabase.from('swimmers').select('*').in('id', ids)) as Row[]).map(toSwimmer);
  }, IDS_AT_ONCE);
  const familyStore = createIdStore<Family>(async (ids) => {
    if (myRole === 'instructor') {
      const people = await workedOut<{ families: Row[] }>('instructor_people', { p_family_ids: ids });
      return people ? people.families.map(toFamily) : (await backend.getFamilies({})).filter((x) => ids.includes(x.id));
    }
    return (check(await supabase.from('families').select('*, swimmers(id)').in('id', ids)) as Row[]).map(toFamily);
  }, IDS_AT_ONCE);
  const slotStore = createIdStore<Slot>(
    async (ids) => (check(await supabase.from('slots').select('*').in('id', ids)) as Row[]).map(toSlot),
    IDS_AT_ONCE,
  );
  const photoStore = createIdStore<{ id: string; url: string }>(async (ids) => {
    const { data, error } = await supabase.from('account_photos').select('account_id, photo_url').in('account_id', ids);
    // An older test database has no photos table yet: no pictures.
    if (error && isOutdatedDatabase(error)) return [];
    return (check({ data, error }) as Row[]).map((x) => ({ id: x.account_id, url: x.photo_url }));
  }, 25);
  /** Tables whose rows are kept by id. */
  const STORES: Record<string, { drop: (id: string) => void; clear: () => void }[]> = {
    swimmers: [swimmerStore, familyStore],
    families: [familyStore],
    account_photos: [photoStore],
    slots: [slotStore],
  };
  function clearStores(tables: readonly string[] = Object.keys(STORES)) {
    for (const t of tables) STORES[t]?.forEach((store) => store.clear());
    // Whose contact details and notes an instructor may read depends on their bookings.
    if (myRole === 'instructor' && tables.some((t) => WORKS_WITH.includes(t))) {
      swimmerStore.clear();
      familyStore.clear();
    }
  }

  /** Read again, a while from now, what the database works out from many rows. */
  const workedOutTimers = new Map<string, ReturnType<typeof setTimeout>>();
  function workedOutSoon(kind: keyof typeof WORKED_OUT) {
    const wait = myRole && WORKED_OUT[kind][myRole];
    if (!wait || workedOutTimers.has(kind)) return;
    workedOutTimers.set(
      kind,
      setTimeout(
        () => {
          workedOutTimers.delete(kind);
          refreshSoon([kind], 0);
        },
        // Not everyone in the same second.
        wait * (0.5 + Math.random()),
      ),
    );
  }

  // Changes made by others: note which tables, then refresh the screens once.
  const changedTables = new Set<string>();
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  let refreshAt = Infinity;
  function refreshSoon(tables: string[], delay: number) {
    tables.forEach((t) => changedTables.add(t));
    const at = Date.now() + delay;
    if (at >= refreshAt) return; // one is coming sooner
    clearTimeout(refreshTimer);
    refreshAt = at;
    refreshTimer = setTimeout(() => {
      refreshAt = Infinity;
      cache.changed(changedTables);
      changedTables.clear();
      notify();
    }, delay);
  }

  /** The newest change seen of each slot and request, so a message that arrives late can't undo a newer one. */
  const newest = new Map<string, string>();
  /** Up to when each list is complete: later changes are asked for by catchUp(). Set by the first read. */
  const completeTo: Partial<Record<'slots' | 'requests', string>> = {};
  const startingPoint: Partial<Record<'slots' | 'requests', Promise<void>>> = {};
  /**
   * With the first list of slots or requests, ask when the newest one in the
   * club changed. The lists hold only what a screen shows, so they can't tell.
   */
  function startFrom(table: 'slots' | 'requests') {
    startingPoint[table] ??= (async () => {
      const who = myAccountId;
      let q = supabase.from(table).select('updated_at').order('updated_at', { ascending: false }).limit(1);
      if (table === 'requests' && myRole === 'family') q = q.eq('family_id', who);
      const { data, error } = await q;
      if (who !== myAccountId) return;
      if (error) delete startingPoint[table];
      // None yet: a day back is early enough.
      else completeTo[table] ??= latest(data as Row[]) ?? new Date(Date.now() - 86_400_000).toISOString();
    })().catch(() => {
      delete startingPoint[table];
    });
  }

  /** One row of a booking table, as Supabase Realtime sends it (or as catchUp() read it: 'CHECK'). */
  interface LiveChange {
    eventType: string;
    new: Row;
    old: Row;
    errors?: unknown;
  }
  /**
   * Correct the remembered lists with the changed row itself. One booking used
   * to make every open app download all the time slots again. Returns what the
   * screens have to look at again: nothing, only the reads that use the row on
   * the side ('requests+'), or the whole table when correcting isn't possible.
   */
  function patchRow(table: string, change: LiveChange): string[] {
    const gone = change.eventType === 'DELETE';
    const id: unknown = gone ? change.old?.id : change.new?.id;
    const broken = Array.isArray(change.errors) ? change.errors.length > 0 : !!change.errors;
    if ((table !== 'slots' && table !== 'requests') || broken || typeof id !== 'string') return [table];
    const row = isoTimes(change.new ?? {});
    const at: string | undefined = row.updated_at;
    // The same time again is only news from a live message: one save can change a row twice.
    const isOld = (known: string) => !!at && (known > at || (known === at && change.eventType === 'CHECK'));
    if (at) {
      const known = newest.get(id);
      if (known && isOld(known)) return [];
      newest.set(id, at);
    }
    const older = (item: { updatedAt?: string } | undefined) => !!item?.updatedAt && isOld(item.updatedAt);

    if (table === 'slots') {
      if (!gone && (!row.start_at || !row.status || !row.instructor_id)) return [table];
      // Supabase leaves out a large value that didn't change.
      if (row.booking_type === 'recurring' && !row.recurrence) return [table];
      const slot = gone ? undefined : toSlot(row);
      const kept = slotStore.known(id);
      if (!slot || !kept) slotStore.drop(id);
      else if (!older(kept)) slotStore.put(slot);
      const different = cache.update('getSlots', ([filter], value) => {
        const list = value as Slot[];
        const known = list.find((s) => s.id === id);
        if (older(known)) return list;
        const f = (filter ?? {}) as SlotFilter;
        const fits = slot && slotInList(f, slot);
        return known || fits ? placeInList(list, id, fits ? slot : undefined, bySlotTime) : list;
      });
      const marks = different || kept ? ['slots+'] : [];
      if (myRole === 'instructor' && slot) {
        // Nobody tells an instructor that a request is no longer theirs to see (a
        // colleague picked it up or took the lesson over). The slot shows it.
        let left = false;
        cache.update('getRequests', (_, value) => {
          left ||= (value as Request[]).some((q) =>
            q.slotId ? q.slotId === id && slot.instructorId !== myAccountId : !q.instructorId && q.status === 'pending' && slot.status !== 'open',
          );
          return value;
        });
        if (left) marks.push('requests');
      }
      return marks;
    }

    if (!gone && (!row.family_id || !row.status || !row.created_at)) return [table];
    const request = gone ? undefined : toRequest(row);
    cache.update('getRequests', ([filter], value) => {
      const list = value as Request[];
      const known = list.find((q) => q.id === id);
      if (older(known)) return list;
      const f = (filter ?? {}) as RequestFilter;
      const fits = request && requestInList(f, request);
      return known || fits ? placeInList(list, id, fits ? request : undefined, newestFirst) : list;
    });
    return ['requests+'];
  }
  /**
   * Families hear about every lesson time that changes in the club. Only one
   * on the days their calendar shows is worth asking about again.
   */
  function onMyCalendar(change: LiveChange) {
    const row = change.new ?? {};
    const day = String(row.start_at ?? '').slice(0, 10);
    let shown = false;
    cache.update('getCalendar', ([search], value) => {
      const { from, to, instructorId } = search as CalendarSearch;
      shown ||= (!day || row.booking_type === 'recurring' || (day >= from && day <= to)) && (!instructorId || instructorId === row.instructor_id);
      return value;
    });
    return shown;
  }
  function onLiveChange(table: string, change: LiveChange) {
    const marks = patchRow(table, change);
    // One row changed: only that one is asked for again. (patchRow() did the slots.)
    const row = { ...change.old, ...change.new };
    if (table === 'swimmers') {
      swimmerStore.drop(row.id);
      if (row.family_id) familyStore.drop(row.family_id);
      else familyStore.clear();
    } else if (table === 'families') familyStore.drop(row.id);
    else if (table === 'account_photos') photoStore.drop(row.account_id);
    else clearStores([table].filter((t) => t !== 'slots'));
    if (table === 'requests' || (table === 'slots' && (myRole !== 'family' || onMyCalendar(change)))) workedOutSoon('calendar');
    if (table !== 'account_photos' && table !== 'instructors') workedOutSoon('summary');
    if (!marks.length) return;
    // 200 apps hearing of the same booking must not all ask at the same moment,
    // and a burst of bookings is one refresh: the wait is picked once, not cut
    // short by every new change. A family's own news still shows right away.
    const own = myRole === 'family' && !SHARED_TABLES.includes(table);
    if (own) refreshSoon(table === 'requests' ? [...marks, 'calendar'] : marks, 100);
    else if (refreshAt < Infinity) marks.forEach((t) => changedTables.add(t));
    else if (myRole !== 'family') refreshSoon(marks, 500 + Math.random() * 1000);
    else refreshSoon(marks, marks.includes(table) ? 1000 + Math.random() * 4000 : 500 + Math.random() * 1000);
  }

  /**
   * Ask for the slots or requests that changed since the last time, and correct
   * the lists with them. Returns what to look at again, like patchRow(), or
   * undefined when that can't be told: there's nothing to go by (no rows yet, or
   * scale-200.sql hasn't been run) or the server didn't answer.
   */
  async function catchUp(table: 'slots' | 'requests'): Promise<string[] | undefined> {
    const who = myAccountId;
    const since = completeTo[table];
    if (!since) return undefined;
    const from = new Date(Date.parse(since) - LOOK_BACK).toISOString();
    const { data, error } = await supabase.from(table).select('*').gt('updated_at', from).order('updated_at', { ascending: false }).limit(PAGE);
    if (error) return undefined;
    const rows = data as Row[];
    const upTo = latest(rows);
    if (!upTo || who !== myAccountId || !completeTo[table]) return [];
    if (upTo > completeTo[table]) completeTo[table] = upTo;
    if (rows.length >= PAGE) return upTo > since ? [table] : []; // more than fits: read it all, once
    // While live changes are cut off, this is how the calendar and the counts hear of a booking.
    if (upTo > since) {
      workedOutSoon('calendar');
      workedOutSoon('summary');
    }
    return rows.flatMap((row) => patchRow(table, { eventType: 'CHECK', new: row, old: {} }));
  }
  async function checkForNews(fullCheck: boolean) {
    const who = myAccountId;
    const [slots, requests] = await Promise.all([catchUp('slots'), catchUp('requests')]);
    const marks = [...(slots ?? (fullCheck ? ['slots'] : [])), ...(requests ?? (fullCheck ? ['requests'] : []))];
    if (fullCheck) marks.push(...OTHER_TABLES);
    else if (!live) marks.push('notifications');
    if (who === myAccountId) clearStores(marks);
    // A request that's no longer theirs to see isn't in what changed, so instructors read their short list again.
    if (fullCheck && myRole === 'instructor') marks.push('requests');
    if (marks.length && who === myAccountId) refreshSoon(marks, 0);
  }

  /** Forget what was read and who read it (sign-in and sign-out). */
  function forgetReads() {
    clearTimeout(refreshTimer);
    refreshAt = Infinity;
    changedTables.clear();
    newest.clear();
    delete completeTo.slots;
    delete completeTo.requests;
    delete startingPoint.slots;
    delete startingPoint.requests;
    workedOutTimers.forEach((timer) => clearTimeout(timer));
    workedOutTimers.clear();
    cache.clear();
    clearStores();
  }
  /** This person saved something: show it right away. */
  async function saved(fn: string) {
    if (BOOKING_WRITES.has(fn)) {
      // Only the slots and requests it changed, not the whole lists again.
      // It's saved already, so a slow answer or an error here must not hold that up.
      const soon = (table: 'slots' | 'requests') =>
        Promise.race([
          catchUp(table).catch(() => undefined),
          new Promise<undefined>((done) => setTimeout(done, 3 * SECONDS, undefined)),
        ]);
      const [slots, requests] = await Promise.all([soon('slots'), soon('requests')]);
      const changed = [...BOOKING_TABLES, ...(slots ?? ['slots']), ...(requests ?? ['requests'])];
      clearStores(changed);
      cache.changed(changed);
    } else {
      cache.clear();
      clearStores();
    }
    notify();
  }

  // ---- Google Calendar + Sheet: sync by itself after every change ----
  // A few seconds after the last write, ask the google-sync Edge Function to
  // update the club calendar and the records sheet. If the function isn't
  // deployed yet (no Google keys), stop asking until the app reloads.
  let googleTimer: ReturnType<typeof setTimeout> | undefined;
  let googleOff = false;
  // Families and instructors may only sync the bookings they just changed;
  // a manager syncs everything (calendar and sheet), and names the bookings
  // that changed, which is all a very big club's sync has room for.
  const googlePending = new Set<string>();
  async function runGoogleSync(requestId?: string, changed?: string[]): Promise<GoogleSyncResult> {
    const body = requestId ? { requestId } : changed?.length ? { changed } : {};
    const { data, error } = await supabase.functions.invoke('google-sync', { body });
    if (error) {
      const status = error?.context?.status;
      if (status === 404) {
        googleOff = true;
        return { configured: false, message: 'The google-sync function isn’t set up yet. See docs/payments-and-google.md.' };
      }
      throw await functionError(error);
    }
    return data as GoogleSyncResult;
  }
  function scheduleGoogleSync(result: unknown, queued = false) {
    if (googleOff) return;
    if (!queued) {
      // The booking this write touched: a request, or the request behind a lesson record.
      const r = (result ?? {}) as Row;
      const id = typeof r.requestId === 'string' ? r.requestId : r.swimmerId && r.path ? r.id : undefined;
      if (typeof id === 'string') googlePending.add(id);
      else if (typeof r.id === 'string' && r.instructorId && r.start && r.bookingType) {
        // A lesson time (moved, skipped or cancelled week): sync every booking in it.
        supabase
          .from('requests')
          .select('id')
          .eq('slot_id', r.id)
          .then(({ data }) => {
            for (const x of (data ?? []) as Row[]) googlePending.add(x.id);
            if (data?.length) scheduleGoogleSync(undefined, true);
          });
        if (myRole !== 'manager') return;
      } else if (myRole !== 'manager') return;
    }
    clearTimeout(googleTimer);
    googleTimer = setTimeout(() => {
      // background; the manager can "Sync now" to see errors
      const ids = [...googlePending];
      googlePending.clear();
      if (myRole === 'manager') runGoogleSync(undefined, ids).catch(() => {});
      else {
        for (const id of ids) runGoogleSync(id).catch(() => {});
      }
    }, 3000);
  }

  /**
   * Call a write RPC. If two people changed the same lesson at the same moment
   * and the database had to cancel one of them (deadlock or serialization
   * error), Postgres rolled all of it back, so it's safe to try again: up to
   * twice, after a short random wait.
   */
  async function callWrite(fn: string, args: Row) {
    for (let attempt = 0; ; attempt += 1) {
      const result = await supabase.rpc(fn, args);
      const code = result.error?.code;
      if (attempt >= 2 || (code !== '40P01' && code !== '40001')) return result;
      await new Promise((resolve) => setTimeout(resolve, 50 + Math.random() * 150));
    }
  }

  async function rpc<T>(fn: string, args: Row = {}): Promise<T> {
    const data = check(await callWrite(fn, args));
    await saved(fn);
    scheduleGoogleSync(data);
    return data as T;
  }

  /** A write that has nothing to do with bookings: refresh the screens, but no Google sync. */
  async function write<T>(fn: string, args: Row = {}): Promise<T> {
    const data = check(await callWrite(fn, args));
    await saved(fn);
    return data as T;
  }
  const read = async <T>(fn: string, args: Row = {}) => check(await supabase.rpc(fn, args)) as T;

  /** Whether scale-100k.sql has been run. Undefined until a read needed it. */
  let onePageReads: boolean | undefined;
  /**
   * A read the database works out (scale-100k.sql). Without that file it gives
   * undefined: read the whole lists and work it out here, as before.
   */
  async function workedOut<T>(fn: string, args: Row = {}): Promise<T | undefined> {
    if (onePageReads === false) return undefined;
    const result = await supabase.rpc(fn, args);
    if (result.error?.code === 'PGRST202') {
      onePageReads = false;
      console.warn(`${fn} is missing. In Supabase, open SQL Editor and run supabase/scale-100k.sql (it keeps all the data).`);
      return undefined;
    }
    return check(result) as T;
  }
  const myRequests = () => backend.getRequests(myRole === 'family' ? { familyId: myAccountId } : {});
  async function everyone() {
    const [families, swimmers] = await Promise.all([backend.getFamilies({}), backend.getSwimmers({})]);
    return { families, swimmers };
  }

  // removeAllChannels() is async and ends by closing the socket: if a new channel subscribed
  // before it finished, that close cut it off for good and other phones' changes never arrived.
  // So wait for it, and run one setup after another.
  let listening = Promise.resolve();
  let checking: ReturnType<typeof setInterval> | undefined;
  let checkTimer: ReturnType<typeof setTimeout> | undefined;
  let fullCheckDue = false;
  let stopWaiting: (() => void) | undefined;
  /** Not everyone in the same second. */
  function checkWithin(ms: number, fullCheck: boolean) {
    fullCheckDue ||= fullCheck;
    clearTimeout(checkTimer);
    checkTimer = setTimeout(() => {
      const full = fullCheckDue;
      fullCheckDue = false;
      checkForNews(full).catch(() => undefined);
    }, Math.random() * ms);
  }
  function listenForChanges(account: SignedInAccount) {
    listening = listening.then(() => subscribeToChanges(account)).catch(() => undefined);
  }
  async function stopListening() {
    listening = listening.then(closeChannel).catch(() => undefined);
    await listening;
  }
  async function closeChannel() {
    clearInterval(checking);
    clearTimeout(checkTimer);
    fullCheckDue = false;
    stopWaiting?.();
    live = false;
    await supabase.removeAllChannels();
  }
  async function subscribeToChanges(account: SignedInAccount) {
    await closeChannel();
    const channel = supabase.channel('booking-changes');
    for (const { table, filter } of liveTables(account.role, account.accountId)) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) }, (change) =>
        onLiveChange(table, change),
      );
    }
    // The database's changes start a moment after joining. What happened in
    // between, or while the connection was down, is asked for then.
    let startedBefore = false;
    channel.on('system', {}, (news: { extension?: string; status?: string }) => {
      if (news.extension !== 'postgres_changes') return;
      live = news.status === 'ok';
      if (live) checkWithin(5 * SECONDS, startedBefore);
      startedBefore ||= live;
    });
    channel.subscribe((status) => {
      if (status !== 'SUBSCRIBED') live = false;
    });
    // Live changes can be refused (too many people for the Supabase plan) or drop
    // out. Then this check alone keeps the app up to date.
    let checks = 0;
    let missed = false;
    checking = setInterval(() => {
      // Nobody is looking (another tab, a locked phone): one check when they're back is enough.
      if (AppState.currentState === 'background') {
        missed = true;
        return;
      }
      checks++;
      checkWithin(15 * SECONDS, checks % FULL_CHECK === 0);
    }, CATCH_UP_EVERY);
    const back = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !missed) return;
      missed = false;
      checkWithin(SECONDS, true);
    });
    stopWaiting = () => back.remove();
  }

  /** Who signed in, with their role (after a sign-in or a restored session). */
  async function loadAccount(): Promise<SignedInAccount> {
    const who = await supabase.rpc('whoami');
    if (who.error) {
      // Only a bad sign-in ends the session. A network or database problem
      // keeps it, so Remember me still works once things are back.
      if (isAuthError(who)) await supabase.auth.signOut();
      if (isOutdatedDatabase(who.error)) {
        throw new Error(
          `The test database isn't set up yet (${who.error.message}). Run supabase/schema.sql and supabase/sample-data.sql in the Supabase SQL Editor.`,
        );
      }
      throw new Error('The club’s server is very busy or can’t be reached. Please wait a minute and try again.');
    }
    const account = who.data as SignedInAccount | null;
    if (!account) {
      await supabase.auth.signOut();
      throw new Error('This account has no role yet. Ask a manager to set it up.');
    }
    myRole = account.role;
    myAccountId = account.accountId;
    forgetReads();
    listenForChanges(account);
    return {
      memberId: account.memberId,
      role: account.role,
      accountId: account.accountId,
      displayName: account.displayName,
      // An older test database has no setup flag: treat everyone as set up.
      needsSetup: account.needsSetup === true,
      email: account.email ?? undefined,
      emailVerified: account.emailVerified === true,
    };
  }

  const backend: DataBackend = {
    async signIn(memberId, password) {
      const tryOnce = () => supabase.auth.signInWithPassword({ email: memberEmail(memberId), password });
      const busy = (e: { status?: number } | null) => e?.status === 429 || (e?.status ?? 0) >= 500;
      let { error } = await tryOnce();
      if (busy(error)) {
        // Many people behind the club's one Wi-Fi address, or a very busy moment: once more by itself.
        await new Promise((done) => setTimeout(done, (3 + Math.random() * 5) * SECONDS));
        ({ error } = await tryOnce());
      }
      if (error) {
        if (error.code === 'invalid_credentials' || error.status === 400) return undefined;
        if (busy(error)) {
          throw new Error('Lots of people are signing in right now. Please wait a minute and try again.');
        }
        throw new Error(error.message);
      }
      return loadAccount();
    },

    async restoreSession() {
      // Remember me: the sign-in saved on this device, refreshed if it expired.
      const { data } = await supabase.auth.getSession();
      if (!data.session) return undefined;
      try {
        return await loadAccount();
      } catch {
        // loadAccount() already signed out if the saved sign-in is bad or has
        // no profile. Anything else (offline, server hiccup): keep it for next time.
        return undefined;
      }
    },

    async registerFamily({ memberId, lastName, password }) {
      const result = check(
        await supabase.rpc('register_family', { p_member_id: memberId, p_last_name: lastName, p_password: password }),
      ) as { error?: string; memberId?: string };
      if (result.error) throw new Error(result.error);
      const account = await this.signIn(result.memberId!, password);
      if (!account) throw new Error('Your account was made, but signing in failed. Try signing in.');
      return account;
    },

    async chargeToMemberAccount(id) {
      try {
        return await rpc<Request>('charge_to_member_account', { p_request_id: id });
      } catch (e) {
        // The family opened the card page, then chose the member account
        // instead: close the card page (it can't be closed once paid), then book.
        if (!/card payment for this lesson is still open/i.test((e as Error).message)) throw e;
        await this.cancelCheckout(id);
        return rpc<Request>('charge_to_member_account', { p_request_id: id });
      }
    },

    async cancelCheckout(requestId) {
      const { error } = await supabase.functions.invoke('create-checkout', { body: { requestId, cancel: true } });
      if (error) throw await functionError(error);
    },

    async getMemberCharges(filter) {
      const rows = await allPages((from, to) => {
        let q = supabase.from('member_charges').select('*').order('created_at', { ascending: false }).order('id');
        if (filter.familyId) q = q.eq('family_id', filter.familyId);
        if (filter.billingMonth) q = q.eq('billing_month', filter.billingMonth);
        return q.range(from, to);
      });
      return rows.map(toCharge);
    },

    markChargesBilled: (month, chargeIds) =>
      rpc<number>('mark_charges_billed', { p_month: month, p_charge_ids: chargeIds }),

    async getClubMembers(memberIds) {
      const rows = await workedOut<ClubMember[]>('club_members_by_id', { p_ids: memberIds });
      if (rows) return rows;
      const ids = new Set(memberIds.map((id) => id.trim().toUpperCase()));
      return (await read<ClubMember[]>('get_club_members')).filter((m) => ids.has(m.memberId.toUpperCase()));
    },
    async searchClubMembers(search) {
      return (
        (await workedOut<ClubMemberPage>('search_club_members', { p_query: search.query, p_limit: search.limit })) ??
        clubMemberSearch(await read<ClubMember[]>('get_club_members'), search)
      );
    },

    async getManagerCounts() {
      const counts = await workedOut<ManagerCounts>('manager_counts');
      if (counts) return counts;
      const orNone = <T>(list: Promise<T[]>) => list.catch(() => [] as T[]);
      const [requests, vouchers, trades, charges, notes, signups, families, deleted] = await Promise.all([
        backend.getRequests({}),
        backend.getVouchers({}),
        orNone(backend.getTrades()),
        orNone(backend.getMemberCharges({})),
        orNone(backend.getNotes({})),
        orNone(backend.getProgramSignups({})),
        backend.getFamilies({}),
        orNone(backend.getDeletedAccounts()),
      ]);
      return managerCounts({ requests, vouchers, trades, charges, notes, signups, families, deleted });
    },

    async searchFamilies(search) {
      const page = await workedOut<{ total: number; families: Row[]; swimmers: Row[] }>('search_families', {
        p_query: search.query,
        p_day: search.day ?? null,
        p_limit: search.limit,
      });
      if (page) return { total: page.total, families: page.families.map(toFamily), swimmers: page.swimmers.map(toSwimmer) };
      const { families, swimmers } = await everyone();
      return familySearch(families, swimmers, search, myRole === 'manager');
    },

    async getFamiliesFree(day, limit) {
      const page = await workedOut<{ counts: Record<string, number>; families: Row[]; swimmers: Row[] }>('families_free', { p_day: day, p_limit: limit });
      if (page) return { counts: page.counts, families: page.families.map(toFamily), swimmers: page.swimmers.map(toSwimmer) };
      const [{ families, swimmers }, me] = await Promise.all([everyone(), backend.getInstructor(myAccountId)]);
      return familiesFree(families, swimmers, me, day, limit);
    },

    async getDecidedRequests(search) {
      const page = await workedOut<{ any: boolean; aheadTotal: number; overTotal: number; requests: Row[]; slots: Row[]; swimmers: Row[] }>(
        'decided_requests',
        { p_query: search.query, p_ahead: search.ahead, p_over: search.over },
      );
      if (page) return { ...page, requests: page.requests.map(toRequest), slots: page.slots.map(toSlot), swimmers: page.swimmers.map(toSwimmer) };
      const [requests, slots, swimmers, instructors] = await Promise.all([
        backend.getRequests({}),
        backend.getSlots({}),
        backend.getSwimmers({}),
        backend.getInstructors(),
      ]);
      return decidedRequests({ requests, slots, swimmers, instructors }, search);
    },

    async getBillingMonths() {
      return (
        (await workedOut<string[]>('billing_months')) ??
        [...new Set((await backend.getMemberCharges({})).map((c) => c.billingMonth))].sort().reverse()
      );
    },

    async getNoteCounts() {
      const known = await workedOut<Partial<Record<Note['kind'], number>>>('note_counts');
      if (known) return known;
      const counts: Partial<Record<Note['kind'], number>> = {};
      for (const n of await backend.getNotes({})) counts[n.kind] = (counts[n.kind] ?? 0) + 1;
      return counts;
    },

    async getOpenTimes() {
      return (
        (await workedOut<Record<string, number>>('open_times')) ??
        openTimes(await backend.getSlots({ status: 'open' }), await myRequests(), myRole === 'family' ? myAccountId : undefined)
      );
    },

    async getCalendar(search) {
      type Rows = Omit<CalendarPage, 'slots' | 'requests' | 'families' | 'swimmers'> & Record<'slots' | 'requests' | 'families' | 'swimmers', Row[]>;
      const page = await workedOut<Rows>('lesson_calendar', {
        p_from: search.from,
        p_to: search.to,
        p_instructor_id: search.instructorId ?? null,
        p_each: search.each,
      });
      if (page) {
        return {
          ...page,
          firstUpcoming: opt(page.firstUpcoming),
          kinds: opt(page.kinds),
          slots: page.slots.map(toSlot),
          requests: page.requests.map(toRequest),
          families: page.families.map(toFamily),
          swimmers: page.swimmers.map(toSwimmer),
        };
      }
      const [slots, requests, { families, swimmers }, instructors] = await Promise.all([
        backend.getSlots({}),
        myRequests(),
        everyone(),
        backend.getInstructors(),
      ]);
      return calendarPage({ slots, requests, families, swimmers, instructors }, search, myRole === 'family' ? myAccountId : undefined);
    },
    saveClubMembers: (rows, replace) => rpc<number>('save_club_members', { p_rows: rows, p_replace: replace }),
    async setClubMemberStatus(memberId, status) {
      await rpc('set_club_member_status', { p_member_id: memberId, p_status: status });
    },

    async getTrades() {
      const trades = (await allPages((from, to) => supabase.from('shift_trades').select('*').order('created_at', { ascending: false }).order('id').range(from, to))).map(toTrade);
      // The booked swimmers' levels on live trades (instructors can't read other
      // instructors' bookings), so the board can tell who can take each one.
      let rows: Row[];
      try {
        rows = await allPages((from, to) => supabase.rpc('trade_swimmer_levels').order('trade_id').range(from, to));
      } catch {
        cache.forget('getTrades');
        return trades;
      }
      const levels = new Map(rows.map((r) => [r.trade_id as string, (r.levels ?? []) as SwimLevel[]]));
      return trades.map((t) => (levels.has(t.id) ? { ...t, swimmerLevels: levels.get(t.id) } : t));
    },
    postTrade: (input) => rpc<ShiftTrade>('post_trade', { p_slot_id: input.slotId, p_kind: input.kind, p_note: input.note ?? null }),
    claimTrade: (id, swapSlotId) => rpc<ShiftTrade>('claim_trade', { p_trade_id: id, p_swap_slot_id: swapSlotId ?? null }),
    decideTrade: (id, approve, reason) =>
      rpc<ShiftTrade>('decide_trade', { p_trade_id: id, p_approve: approve, p_reason: reason ?? null }),
    withdrawTrade: (id) => rpc<ShiftTrade>('withdraw_trade', { p_trade_id: id }),
    sosTrade: (id) => rpc<{ trade: ShiftTrade; notified: number }>('sos_trade', { p_trade_id: id }),

    async getNotifications() {
      // An older test database has no notifications yet: show none instead of an error.
      const { data, error } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(50);
      if (error) {
        cache.forget('getNotifications'); // a stand-in: ask again next time
        return [];
      }
      return (data as Row[]).map(toNotification);
    },
    async markNotificationsRead() {
      const { error } = await supabase.rpc('mark_notifications_read');
      if (error) return;
      cache.changed(['notifications']);
      notify();
    },

    async getNotes(filter) {
      const rows = await firstRows(filter.limit, (from, to) => {
        let q = supabase.from('notes').select('*').order('created_at', { ascending: false }).order('id');
        if (filter.kind) q = q.eq('kind', filter.kind);
        if (filter.instructorId) q = q.eq('instructor_id', filter.instructorId);
        if (filter.familyId) q = q.eq('family_id', filter.familyId);
        if (filter.swimmerId) q = q.eq('swimmer_id', filter.swimmerId);
        return q.range(from, to);
      });
      return rows.map(toNote);
    },
    addNote: (input) =>
      rpc<Note>('add_note', {
        p_kind: input.kind,
        p_body: input.body,
        p_instructor_id: input.instructorId ?? null,
        p_family_id: input.familyId ?? null,
        p_swimmer_id: input.swimmerId ?? null,
      }),

    getMembershipRules: () => read<MembershipRule[]>('get_membership_rules'),
    async saveMembershipRules(rules) {
      await write('save_membership_rules', { p_rules: rules });
    },
    getWaitlist: () => read<WaitlistEntry[]>('get_waitlist'),
    importWaitlist: (rows) => write<number>('import_waitlist', { p_rows: rows }),
    async setWaitlistStatus(entryId, status) {
      await write('set_waitlist_status', { p_id: entryId, p_status: status });
    },
    async fetchGoogleFormWaitlist() {
      const { data, error } = await supabase.functions.invoke('google-waitlist', { body: {} });
      if (error) {
        if (error?.context?.status === 404) {
          throw new Error('The Google Form link isn’t set up yet. Deploy the google-waitlist function (see docs/waitlist-and-programs.md), or paste the responses for now.');
        }
        throw await functionError(error);
      }
      return (data as { rows: string[][] }).rows;
    },
    getPrograms: () => read<GroupProgram[]>('get_programs'),
    saveProgram: (input) => write<GroupProgram>('save_program', { p_program: input }),
    getProgramSignups: (filter) =>
      read<ProgramSignup[]>('get_program_signups', { p_family_id: filter.familyId ?? null, p_program_id: filter.programId ?? null }),
    signUpForProgram: (programId, swimmerId) => write<ProgramSignup>('sign_up_for_program', { p_program_id: programId, p_swimmer_id: swimmerId }),
    async cancelProgramSignup(signupId) {
      await write('cancel_program_signup', { p_id: signupId });
    },
    async approveProgramSignup(signupId) {
      await write('approve_program_signup', { p_id: signupId });
    },
    async declineProgramSignup(signupId, reason) {
      await write('decline_program_signup', { p_id: signupId, p_reason: reason?.trim() || null });
    },
    getPointEntries: (filter) => read<PointEntry[]>('get_point_entries', { p_instructor_id: filter.instructorId ?? null }),
    addPointEntry: (input) =>
      write<PointEntry>('add_point_entry', {
        p_instructor_id: input.instructorId,
        p_points: input.points,
        p_reason: input.reason,
        p_earned_on: input.earnedOn,
      }),

    async getLiveRecordLinks() {
      const token = await supabase.rpc('get_records_link_token');
      if (token.error) {
        cache.forget('getLiveRecordLinks');
        return { message: isOutdatedDatabase(token.error) ? UPDATE_DATABASE : token.error.message };
      }
      const base = process.env.EXPO_PUBLIC_SUPABASE_URL!.replace(/\/$/, '');
      const sheetId = process.env.EXPO_PUBLIC_GOOGLE_SHEET_ID;
      return {
        excelUrl: `${base}/functions/v1/live-excel?token=${token.data as string}`,
        googleSheetUrl: sheetId ? `https://docs.google.com/spreadsheets/d/${sheetId}/edit` : undefined,
      };
    },


    async sendEmailCode(email) {
      const { data, error } = await supabase.functions.invoke('send-email-code', { body: { email } });
      if (error) {
        if (error?.context?.status === 404) {
          throw new Error('Emailed codes aren’t set up yet. Please ask a manager or the front desk.');
        }
        throw await functionError(error);
      }
      return data as EmailCodeSent;
    },

    async verifyEmailCode(email, code) {
      // A wrong code comes back as { error } (not a database error), so the try is counted.
      const account = await rpc<SignedInAccount & { error?: string }>('verify_email_code', { p_email: email, p_code: code });
      if (account.error) throw new Error(account.error);
      return { ...account, emailVerified: true };
    },

    async completeSetup(input) {
      const account = await rpc<SignedInAccount>('complete_setup', { p_setup: input });
      return { ...account, needsSetup: false, emailVerified: account.emailVerified === true };
    },

    getManagers: () => read<ManagerAccount[]>('get_managers'),
    createManagerAccount: (name, password) => write<{ memberId: string }>('create_manager_account', { p_name: name, p_password: password }),

    async changeMyPassword(current, next) {
      // A wrong password comes back as { error } (not a database error), so the try is counted.
      const result = await read<{ error?: string }>('change_my_password', { p_current: current, p_new: next });
      if (result.error) throw new Error(result.error);
    },
    resetAccountPassword: (accountId, password) =>
      read<{ memberId: string }>('reset_account_password', { p_account_id: accountId, p_password: password }),

    async sendPasswordReset(memberId) {
      const { error } = await supabase.functions.invoke('reset-password', { body: { memberId } });
      if (!error) return;
      // The function isn't installed yet (docs/backend.md).
      if (error?.context?.status === 404) throw new Error(NO_RESET_EMAIL);
      throw await functionError(error);
    },
    async finishPasswordReset(memberId, code, password) {
      const result = await read<{ error?: string }>('finish_password_reset', { p_member_id: memberId, p_code: code, p_password: password });
      if (result.error) throw new Error(result.error);
    },

    async getManagerProfile(id) {
      // An older test database has no manager profiles table yet.
      const { data, error } = await supabase.from('manager_profiles').select('*').eq('account_id', id).maybeSingle();
      if (error) cache.forget('getManagerProfile');
      if (error || !data) return undefined;
      const r = data as Row;
      return {
        id: r.account_id,
        name: r.name,
        title: r.title,
        email: r.email,
        phone: r.phone,
        teaches: r.teaches,
        availability: r.availability ?? [],
      } satisfies ManagerProfile;
    },

    async signOut() {
      myRole = undefined;
      forgetReads();
      await stopListening();
      await supabase.auth.signOut();
    },

    async deleteMyAccount(confirm) {
      await rpc('delete_my_account', { p_confirm: confirm });
      myRole = undefined;
      forgetReads();
      await stopListening();
      // The login is gone on the server; just forget the session on this device.
      await supabase.auth.signOut({ scope: 'local' });
    },

    async confirmFamilyMembership(familyId) {
      await write('confirm_family_membership', { p_family_id: familyId });
    },

    async removeFamily(familyId, confirm) {
      await rpc('remove_family', { p_family_id: familyId, p_confirm: confirm });
    },

    getDeletedAccounts: () => read<DeletedAccount[]>('get_deleted_accounts'),
    restoreDeletedAccount: (id) => write<RestoreResult>('restore_deleted_account', { p_id: id }),
    async eraseDeletedAccount(id) {
      await write('erase_deleted_account', { p_id: id });
    },

    async getInstructors() {
      return (await allPages((from, to) => supabase.from('instructors').select('*').order('name').order('id').range(from, to))).map(toInstructor);
    },

    async getInstructor(id) {
      const row = check(await supabase.from('instructors').select('*').eq('id', id).maybeSingle());
      return row ? toInstructor(row) : undefined;
    },

    async createInstructorAccount(input) {
      return rpc('create_instructor_account', {
        p_name: input.name,
        p_password: input.password,
        p_gender: input.gender ?? 'unspecified',
        p_years_experience: input.yearsExperience ?? 0,
        p_bio: input.bio ?? '',
        p_levels_taught: input.levelsTaught ?? ['beginner'],
        p_preferred_age_min: input.preferredAges?.min ?? 3,
        p_preferred_age_max: input.preferredAges?.max ?? 17,
        p_tier: input.tier ?? 'junior',
      });
    },

    async getFamily(id) {
      const row: Row | null = check(
        await supabase.from('families').select('*, swimmers(id)').eq('id', id).maybeSingle(),
      );
      if (row || myRole !== 'instructor') return row ? toFamily(row) : undefined;
      return (await backend.getFamilies({ ids: [id] }))[0];
    },

    async getFamilies(filter) {
      if (filter.ids) return familyStore.get(filter.ids);
      const full = (await allPages((from, to) => supabase.from('families').select('*, swimmers(id)').order('guardian_name').order('id').range(from, to))).map(toFamily);
      if (myRole !== 'instructor') return full;
      // Instructors read full records only for families they work with. Everyone
      // else comes from the short directory (no phone, email or membership number).
      let data: Row[];
      try {
        data = await allPages((from, to) => supabase.rpc('instructor_family_directory').order('id').range(from, to));
      } catch {
        cache.forget('getFamilies');
        return full;
      }
      const have = new Set(full.map((f) => f.id));
      const rest = data
        .filter((r) => !have.has(r.id))
        .map((r) => ({ ...toFamily({ ...r, member_id: '', email: '', phone: '' }), swimmerIds: r.swimmer_ids ?? [] }));
      return [...full, ...rest].sort((a, b) => a.guardianName.localeCompare(b.guardianName));
    },

    async getSwimmers(filter) {
      if (filter.ids) return swimmerStore.get(filter.ids);
      const rows = await allPages((from, to) => {
        let q = supabase.from('swimmers').select('*').order('name').order('id');
        if (filter.familyId) q = q.eq('family_id', filter.familyId);
        if (filter.instructorId) q = q.eq('assigned_instructor_id', filter.instructorId);
        if (filter.onWaitlist) q = q.is('on_waitlist', true);
        return q.range(from, to);
      });
      const full = rows.map(toSwimmer);
      if (myRole !== 'instructor') return full;
      // Same as getFamilies(): other families' swimmers without the notes.
      let data: Row[];
      try {
        data = await allPages((from, to) => supabase.rpc('instructor_swimmer_directory').order('id').range(from, to));
      } catch {
        cache.forget('getSwimmers');
        return full;
      }
      const have = new Set(full.map((x) => x.id));
      const rest = data
        .filter((r) => !have.has(r.id))
        .map((r) => toSwimmer({ ...r, notes: null }))
        .filter(
          (x) =>
            (!filter.familyId || x.familyId === filter.familyId) &&
            (!filter.instructorId || x.assignedInstructorId === filter.instructorId) &&
            (!filter.onWaitlist || x.onWaitlist),
        );
      return [...full, ...rest].sort((a, b) => a.name.localeCompare(b.name));
    },

    async updateSwimmer(swimmerId, details) {
      return toSwimmer(await rpc('update_swimmer', { p_swimmer_id: swimmerId, p_details: details }));
    },

    async getSlots(filter) {
      void startFrom('slots');
      if (filter.ids) return (await slotStore.get(filter.ids)).filter((s) => slotInList(filter, s)).sort(bySlotTime);
      const rows = await allPages((from, to) => {
        let q = supabase.from('slots').select('*').order('start_at').order('id');
        if (filter.instructorId) q = q.eq('instructor_id', filter.instructorId);
        if (filter.status) q = q.eq('status', filter.status);
        // From yesterday, so a lesson earlier today is never missing; exactly what's ahead is worked out below.
        if (filter.ahead) q = q.or(`start_at.gte.${new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)},booking_type.eq.recurring`);
        // That day's one-time lessons, and every series running around it (one week can be moved by up to a week).
        if (filter.day) {
          const near = (days: number) => addDaysTo(`${filter.day}T00:00:00`, days).slice(0, 10);
          q = q.or(
            `and(booking_type.eq.one-time,start_at.gte.${filter.day},start_at.lt.${near(1)}),` +
              `and(booking_type.eq.recurring,start_at.lt.${near(8)},or(recurrence->>endDate.is.null,recurrence->>endDate.gte.${near(-7)}))`,
          );
        }
        return q.range(from, to);
      });
      const slots = rows.map(toSlot);
      return filter.ahead || filter.day ? slots.filter((s) => slotInList(filter, s)) : slots;
    },

    async createSlot(input) {
      return rpc<Slot>('create_slot', {
        p_instructor_id: input.instructorId,
        p_start: input.start,
        p_length_minutes: input.lengthMinutes,
        p_booking_type: input.bookingType,
        p_recurrence: input.recurrence ?? null,
        p_note: input.note ?? null,
        p_lesson_type: input.lessonType ?? 'private',
      });
    },

    async cancelSlot(slotId) {
      return rpc<Slot>('cancel_slot', { p_slot_id: slotId });
    },

    async getRequests(filter) {
      void startFrom('requests');
      const { slotIds, swimmerIds, ...rest } = filter;
      const some = slotIds ?? swimmerIds;
      if (some) {
        const column = slotIds ? 'slot_id' : 'swimmer_id';
        const found = await inParts(some, (part) =>
          allPages((from, to) => supabase.from('requests').select('*').in(column, part).order('created_at', { ascending: false }).order('id').range(from, to)),
        );
        return found.map(toRequest).filter((x) => requestInList(rest, x)).sort(newestFirst);
      }
      const rows = await allPages((from, to) => {
        let q = supabase.from('requests').select('*').order('created_at', { ascending: false }).order('id');
        if (filter.familyId) q = q.eq('family_id', filter.familyId);
        if (filter.instructorId) q = q.eq('instructor_id', filter.instructorId);
        if (filter.status) q = q.eq('status', filter.status);
        if (filter.openToAny) q = q.eq('status', 'pending').is('slot_id', null).is('instructor_id', null);
        return q.range(from, to);
      });
      return rows.map(toRequest);
    },

    async createRequest(input) {
      return rpc<Request>('create_request', {
        p_family_id: input.familyId,
        p_swimmer_id: input.swimmerId,
        p_slot_id: input.slotId ?? null,
        p_instructor_id: input.instructorId ?? null,
        p_path: input.path,
        p_booking_type: input.bookingType,
        p_length_minutes: input.lengthMinutes,
        p_lesson_type: input.lessonType ?? 'private',
        p_preferred_times: input.preferredTimes ?? null,
      });
    },

    approveRequest: (id) => rpc<Request>('approve_request', { p_request_id: id }),
    denyRequest: (id, reason) => rpc<Request>('deny_request', { p_request_id: id, p_reason: reason }),
    cancelMyRequest: (id) => rpc<Request>('cancel_my_request', { p_request_id: id }),
    cancelBooking: (id) => rpc<Request>('cancel_booking', { p_request_id: id }),
    confirmRequest: (id) => rpc<Request>('confirm_request', { p_request_id: id }),

    async getSettings(): Promise<AppSettings> {
      // An older test database has no settings table yet: that means sample payments.
      // Only the columns the app needs (never select('*') on settings).
      const { data, error } = await supabase.from('app_settings').select('payments_mode, member_billing').maybeSingle();
      if (error) {
        cache.forget('getSettings');
        return { paymentsMode: 'sample', memberBilling: true };
      }
      const row = data as Row | null;
      return { paymentsMode: row?.payments_mode ?? 'sample', memberBilling: row?.member_billing !== false };
    },

    async startCheckout(requestId, returnUrl) {
      const { data: settings } = await supabase.from('app_settings').select('payments_mode').maybeSingle();
      const paymentsMode = (settings as Row | null)?.payments_mode ?? 'sample';
      if (paymentsMode === 'sample') {
        return { kind: 'confirmed', request: await rpc<Request>('confirm_request', { p_request_id: requestId }) };
      }
      const { data, error } = await supabase.functions.invoke('create-checkout', {
        body: { requestId, returnUrl },
      });
      if (error) throw await functionError(error);
      return { kind: 'redirect', url: (data as { url: string }).url };
    },

    async getLessonRecords(filter) {
      const rows = await allPages((from, to) => {
        let q = supabase.from('lesson_records').select('*').order('lesson_at', { ascending: false }).order('id');
        if (filter.familyId) q = q.eq('family_id', filter.familyId);
        if (filter.instructorId) q = q.eq('instructor_id', filter.instructorId);
        if (filter.requestId) q = q.eq('request_id', filter.requestId);
        if (filter.voucherId) q = q.eq('voucher_id', filter.voucherId);
        if (filter.toFollowUp) {
          const late = new Date(Date.now() - UNSIGNED_AFTER_MS).toISOString();
          q = q.or(`disputed_at.not.is.null,and(signed_at.is.null,filled_at.lt.${late})`);
        }
        return q.range(from, to);
      });
      return rows.map(toLessonRecord);
    },

    saveLessonRecord: (input) =>
      rpc<LessonRecord>('save_lesson_record', {
        p_request_id: input.requestId,
        p_lesson_at: input.lessonAt,
        p_attendance: input.attendance,
        p_level: input.levelWorkedOn,
        p_skills: input.skills,
        p_notes: input.notes,
      }),

    signLessonRecord: (recordId, signature) =>
      rpc<LessonRecord>('sign_lesson_record', {
        p_record_id: recordId,
        p_signed_name: signature.name,
        p_signature_path: signature.path,
      }),

    instructorSignLessonRecord: (recordId, signature) =>
      rpc<LessonRecord>('instructor_sign_lesson_record', {
        p_record_id: recordId,
        p_signed_name: signature.name,
        p_signature_path: signature.path,
      }),

    moveOccurrence: (slotId, date, newStart) =>
      rpc<Slot>('move_occurrence', { p_slot_id: slotId, p_date: date, p_new_start: newStart }),

    pickUpRequest: (requestId, slotId) => rpc<Request>('pick_up_request', { p_request_id: requestId, p_slot_id: slotId }),

    async getOffers(filter) {
      const rows = await allPages((from, to) => {
        let q = supabase.from('offers').select('*, offer_replies(*)').order('created_at', { ascending: false }).order('id');
        if (filter.instructorId) q = q.eq('instructor_id', filter.instructorId);
        return q.range(from, to);
      });
      const offers = rows.map(toOffer);
      if (!filter.familyId) return offers;
      // Row Level Security already limits a family to offers for their swimmers;
      // a manager filtering by family needs the family's swimmers.
      const swimmers = check(await supabase.from('swimmers').select('id').eq('family_id', filter.familyId)) as Row[];
      const ids = new Set(swimmers.map((x) => x.id));
      return offers.filter((o) => o.swimmerIds.some((id) => ids.has(id)));
    },

    sendOffer: (input) =>
      rpc<Offer>('send_offer', {
        p_kind: input.kind,
        p_slot_ids: input.slotIds,
        p_fallback_slot_ids: input.fallbackSlotIds ?? [],
        p_swimmer_ids: input.swimmerIds,
        p_note: input.note ?? null,
      }),
    releaseOfferFallback: (offerId) => rpc<Offer>('release_offer_fallback', { p_offer_id: offerId }),
    answerOffer: (offerId, swimmerId, slotId) =>
      rpc<Offer>('answer_offer', { p_offer_id: offerId, p_swimmer_id: swimmerId, p_slot_id: slotId }),
    withdrawOffer: (offerId) => rpc<Offer>('withdraw_offer', { p_offer_id: offerId }),

    async getProfilePhotos(ids) {
      return Object.fromEntries((await photoStore.get(ids)).map((x) => [x.id, x.url]));
    },

    async setMyPhoto(photoUrl) {
      await rpc('set_my_photo', { p_photo_url: photoUrl });
    },

    disputeLessonRecord: (recordId, reason) =>
      rpc<LessonRecord>('dispute_lesson_record', { p_record_id: recordId, p_reason: reason }),

    async getVouchers(filter) {
      const rows = await firstRows(filter.limit, (from, to) => {
        let q = supabase.from('vouchers').select('*, lesson_records(id)').order('turned_in_at', { ascending: false }).order('id');
        if (filter.instructorId) q = q.eq('instructor_id', filter.instructorId);
        return q.range(from, to);
      });
      return rows.map(toVoucher);
    },

    turnInVoucher: () => rpc<Voucher>('turn_in_voucher'),
    approveVoucher: (voucherId) => rpc<Voucher>('approve_voucher', { p_voucher_id: voucherId }),

    syncGoogle: (requestId) => runGoogleSync(requestId),

    async resetSampleData() {
      await rpc('reset_sample_data');
    },
  };

  // Every read goes through the cache. The key holds the arguments; signing in or out empties it.
  function remember(name: keyof typeof READS | (typeof READS_NOT_LIVE)[number], tables: () => string[], maxAge: () => number) {
    const load = (backend[name] as (...args: unknown[]) => Promise<unknown>).bind(backend);
    const cached = (...args: unknown[]) =>
      cache.read(`${name}:${JSON.stringify(args)}`, tables(), maxAge(), () => load(...args));
    Object.assign(backend, { [name]: cached });
  }
  for (const name of Object.keys(READS) as (keyof typeof READS)[]) {
    remember(name, () => (myRole === 'instructor' && INSTRUCTOR_READS[name]) || (myRole === 'family' && FAMILY_READS[name]) || READS[name], () => {
      // Kept up to date by catchUp(), live or not.
      const caughtUp = (name === 'getSlots' && completeTo.slots) || (name === 'getRequests' && completeTo.requests);
      return live || caughtUp ? LIVE_MAX_AGE : NOT_LIVE_MAX_AGE;
    });
  }
  for (const name of READS_NOT_LIVE) remember(name, () => ['notifications'], () => NOT_LIVE_MAX_AGE);

  return backend;
}
