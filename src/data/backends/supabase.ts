/**
 * Supabase backend. Reads come straight from the tables (Row Level Security
 * filters them per account). Every write calls a database function from
 * supabase/schema.sql, which checks the role and the booking rules.
 *
 * Realtime: after sign-in the app listens for changes to the booking tables,
 * so when one phone approves a request, every other phone refreshes.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import type { Family, Instructor, LessonRecord, Request, Slot, Swimmer, Voucher } from '@/types/booking';

import type { AppSettings, DataBackend, GoogleSyncResult, SignedInAccount } from '../api-types';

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
    status: r.status,
    note: opt(r.note),
    createdAt: r.created_at,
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
    status: r.status,
    denialReason: opt(r.denial_reason),
    paidAt: opt(r.paid_at),
    paymentRef: opt(r.payment_ref),
    amountCents: opt(r.amount_cents),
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

const UPDATE_DATABASE =
  'The shared test database needs an update for this feature. In Supabase, open SQL Editor and run supabase/schema.sql, then supabase/sample-data.sql.';

/** Database errors carry a plain-English message from schema.sql. */
function check<T>(result: { data: T | null; error: { message: string; code?: string } | null }): T {
  if (result.error) {
    if (isOutdatedDatabase(result.error)) throw new Error(UPDATE_DATABASE);
    throw new Error(result.error.message);
  }
  return result.data as T;
}

export function createSupabaseBackend(supabase: SupabaseClient, notify: () => void): DataBackend {
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  // Many rows can change at once (e.g. a reset); refresh screens once.
  const notifySoon = () => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(notify, 100);
  };

  // ---- Google Calendar + Sheet: sync by itself after every change ----
  // A few seconds after the last write, ask the google-sync Edge Function to
  // update the club calendar and the records sheet. If the function isn't
  // deployed yet (no Google keys), stop asking until the app reloads.
  let googleTimer: ReturnType<typeof setTimeout> | undefined;
  let googleOff = false;
  async function runGoogleSync(): Promise<GoogleSyncResult> {
    const { data, error } = await supabase.functions.invoke('google-sync', { body: {} });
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
  function scheduleGoogleSync() {
    if (googleOff) return;
    clearTimeout(googleTimer);
    googleTimer = setTimeout(() => {
      runGoogleSync().catch(() => {}); // background; the manager can "Sync now" to see errors
    }, 3000);
  }

  async function rpc<T>(fn: string, args: Row = {}): Promise<T> {
    const data = check(await supabase.rpc(fn, args));
    notify();
    scheduleGoogleSync();
    return data as T;
  }

  function listenForChanges() {
    supabase.removeAllChannels();
    const channel = supabase.channel('booking-changes');
    for (const table of ['instructors', 'families', 'swimmers', 'slots', 'requests', 'lesson_records', 'vouchers']) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, notifySoon);
    }
    channel.subscribe();
  }

  return {
    async signIn(memberId, password) {
      const { error } = await supabase.auth.signInWithPassword({ email: memberEmail(memberId), password });
      if (error) {
        if (error.code === 'invalid_credentials' || error.status === 400) return undefined;
        throw new Error(error.message);
      }
      const who = await supabase.rpc('whoami');
      if (who.error) {
        await supabase.auth.signOut();
        throw new Error(
          `The test database isn't set up yet (${who.error.message}). Run supabase/schema.sql and supabase/sample-data.sql in the Supabase SQL Editor.`,
        );
      }
      const account = who.data as SignedInAccount | null;
      if (!account) {
        await supabase.auth.signOut();
        throw new Error('This account has no role yet. Ask a manager to set it up.');
      }
      listenForChanges();
      return { role: account.role, accountId: account.accountId, displayName: account.displayName };
    },

    async signOut() {
      await supabase.removeAllChannels();
      await supabase.auth.signOut();
    },

    async getInstructors() {
      return check(await supabase.from('instructors').select('*').order('name')).map(toInstructor);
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
      });
    },

    async getFamily(id) {
      const row: Row | null = check(
        await supabase.from('families').select('*, swimmers(id)').eq('id', id).maybeSingle(),
      );
      return row ? toFamily(row) : undefined;
    },

    async getFamilies() {
      return check(await supabase.from('families').select('*, swimmers(id)').order('guardian_name')).map(toFamily);
    },

    async getSwimmers(filter) {
      let q = supabase.from('swimmers').select('*').order('name');
      if (filter.familyId) q = q.eq('family_id', filter.familyId);
      return check(await q).map(toSwimmer);
    },

    async updateSwimmer(swimmerId, details) {
      return toSwimmer(await rpc('update_swimmer', { p_swimmer_id: swimmerId, p_details: details }));
    },

    async getSlots(filter) {
      let q = supabase.from('slots').select('*').order('start_at');
      if (filter.instructorId) q = q.eq('instructor_id', filter.instructorId);
      if (filter.status) q = q.eq('status', filter.status);
      return check(await q).map(toSlot);
    },

    async createSlot(input) {
      return rpc<Slot>('create_slot', {
        p_instructor_id: input.instructorId,
        p_start: input.start,
        p_length_minutes: input.lengthMinutes,
        p_booking_type: input.bookingType,
        p_recurrence: input.recurrence ?? null,
        p_note: input.note ?? null,
      });
    },

    async cancelSlot(slotId) {
      return rpc<Slot>('cancel_slot', { p_slot_id: slotId });
    },

    async getRequests(filter) {
      let q = supabase.from('requests').select('*').order('created_at', { ascending: false });
      if (filter.familyId) q = q.eq('family_id', filter.familyId);
      if (filter.instructorId) q = q.eq('instructor_id', filter.instructorId);
      if (filter.status) q = q.eq('status', filter.status);
      return check(await q).map(toRequest);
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
      });
    },

    approveRequest: (id) => rpc<Request>('approve_request', { p_request_id: id }),
    denyRequest: (id, reason) => rpc<Request>('deny_request', { p_request_id: id, p_reason: reason }),
    confirmRequest: (id) => rpc<Request>('confirm_request', { p_request_id: id }),

    async getSettings(): Promise<AppSettings> {
      // An older test database has no settings table yet: that means sample payments.
      const { data, error } = await supabase.from('app_settings').select('*').maybeSingle();
      if (error) return { paymentsMode: 'sample' };
      return { paymentsMode: (data as Row | null)?.payments_mode ?? 'sample' };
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
      let q = supabase.from('lesson_records').select('*').order('lesson_at', { ascending: false });
      if (filter.familyId) q = q.eq('family_id', filter.familyId);
      if (filter.instructorId) q = q.eq('instructor_id', filter.instructorId);
      if (filter.requestId) q = q.eq('request_id', filter.requestId);
      return check(await q).map(toLessonRecord);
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

    disputeLessonRecord: (recordId, reason) =>
      rpc<LessonRecord>('dispute_lesson_record', { p_record_id: recordId, p_reason: reason }),

    async getVouchers(filter) {
      let q = supabase.from('vouchers').select('*, lesson_records(id)').order('turned_in_at', { ascending: false });
      if (filter.instructorId) q = q.eq('instructor_id', filter.instructorId);
      return check(await q).map(toVoucher);
    },

    turnInVoucher: () => rpc<Voucher>('turn_in_voucher'),
    approveVoucher: (voucherId) => rpc<Voucher>('approve_voucher', { p_voucher_id: voucherId }),

    syncGoogle: () => runGoogleSync(),

    async resetSampleData() {
      await rpc('reset_sample_data');
    },
  };
}
