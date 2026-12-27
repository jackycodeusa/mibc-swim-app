/**
 * Reads everything the club records need (lessons, people, lesson records,
 * member charges) with the service role. Used by google-sync (Google Sheet)
 * and live-excel (the live Excel link), so both have the same tabs.
 */
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import type { RecordSources } from './records.ts';

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
const opt = <T>(v: T | null) => (v === null ? undefined : v);
const wall = (v: unknown) => String(v).slice(0, 19).replace(' ', 'T');

/** Above this many families or bookings, one call can't read and copy everything any more. */
const BIG_CLUB = 5000;

/**
 * True when there are too many families or bookings to read and copy in one
 * call (an Edge Function gets about two seconds of work and 256 MB).
 */
export async function isBigClub(admin: SupabaseClient) {
  const counts = await Promise.all(
    ['families', 'requests'].map(async (table) => {
      const { count, error } = await admin.from(table).select('id', { count: 'exact', head: true });
      if (error) throw new Error(`${table}: ${error.message}`);
      return count ?? 0;
    }),
  );
  return counts.some((n) => n > BIG_CLUB);
}

/**
 * With `requestId`, only the rows that one booking needs (the request, its
 * slot, swimmer, family, instructors, lesson records and charges), for a
 * one-booking calendar update; without it, every row.
 */
export async function loadRecordSources(admin: SupabaseClient, requestId?: string): Promise<RecordSources> {
  // Which rows to read from each table: column -> allowed values. None = all.
  let only: Record<string, [string, string[]]> | undefined;
  if (requestId) {
    const { data: q, error } = await admin.from('requests').select('*').eq('id', requestId).maybeSingle();
    if (error) throw new Error(`requests: ${error.message}`);
    const { data: slot } = q?.slot_id
      ? await admin.from('slots').select('instructor_id').eq('id', q.slot_id).maybeSingle()
      : { data: null };
    const ids = (...v: unknown[]) => v.filter((x): x is string => typeof x === 'string' && !!x);
    only = {
      requests: ['id', ids(q?.id)],
      slots: ['id', ids(q?.slot_id)],
      families: ['id', ids(q?.family_id)],
      swimmers: ['id', ids(q?.swimmer_id)],
      instructors: ['id', ids(q?.instructor_id, slot?.instructor_id)],
      lesson_records: ['request_id', ids(q?.id)],
      member_charges: ['request_id', ids(q?.id)],
    };
  }
  // Supabase returns at most 1,000 rows per request, so read in pages, each
  // starting after the last id of the one before (counting past the rows
  // already read gets slower with every page).
  const PAGE = 1000;
  const pages = async (table: string) => {
    const rows: Row[] = [];
    const filter = only?.[table];
    if (filter && filter[1].length === 0) return { rows, error: null };
    let after: string | undefined;
    for (;;) {
      let query = admin.from(table).select('*');
      if (filter) query = query.in(filter[0], filter[1]);
      if (after !== undefined) query = query.gt('id', after);
      const { data, error } = await query.order('id').limit(PAGE);
      if (error) return { rows, error };
      rows.push(...(data as Row[]));
      if (!data || data.length < PAGE) return { rows, error: null };
      after = String(data[data.length - 1].id);
    }
  };
  const all = async (table: string) => {
    const { rows, error } = await pages(table);
    if (error) throw new Error(`${table}: ${error.message}`);
    return rows;
  };
  const [ins, fam, sw, sl, rq, rec] = await Promise.all(
    ['instructors', 'families', 'swimmers', 'slots', 'requests', 'lesson_records'].map(all),
  );
  // Member billing exists once supabase/team-features.sql has been run.
  const { rows: chargeRows, error: chargeError } = await pages('member_charges');
  const charges = chargeError ? undefined : chargeRows;
  return {
    instructors: ins.map((r) => ({
      id: r.id,
      name: r.name,
      gender: r.gender,
      yearsExperience: r.years_experience,
      bio: r.bio,
      preferredAges: { min: r.preferred_age_min, max: r.preferred_age_max },
      levelsTaught: r.levels_taught,
      active: r.active,
      tier: opt(r.tier),
    })),
    families: fam.map((r) => ({
      id: r.id,
      memberId: r.member_id,
      guardianName: r.guardian_name,
      email: r.email,
      phone: r.phone,
      preferredInstructorGender: opt(r.preferred_instructor_gender),
    })),
    swimmers: sw.map((r) => ({
      id: r.id,
      familyId: r.family_id,
      name: r.name,
      pronouns: opt(r.pronouns),
      age: r.age,
      parentEstimatedLevel: r.parent_estimated_level,
      assessedLevel: opt(r.assessed_level),
      experience: r.experience,
      goals: r.goals,
      assignedInstructorId: opt(r.assigned_instructor_id),
      onWaitlist: r.on_waitlist,
    })),
    slots: sl.map((r) => ({
      id: r.id,
      instructorId: r.instructor_id,
      start: wall(r.start_at),
      lengthMinutes: r.length_minutes,
      bookingType: r.booking_type,
      recurrence: opt(r.recurrence),
      status: r.status,
      note: opt(r.note),
    })),
    requests: rq.map((r) => ({
      id: r.id,
      familyId: r.family_id,
      swimmerId: r.swimmer_id,
      slotId: opt(r.slot_id),
      instructorId: opt(r.instructor_id),
      path: r.path,
      bookingType: r.booking_type,
      lengthMinutes: r.length_minutes,
      status: r.status,
      paidAt: opt(r.paid_at),
      paymentRef: opt(r.payment_ref),
      amountCents: opt(r.amount_cents),
      createdAt: r.created_at,
    })),
    lessonRecords: rec.map((r) => ({
      id: r.id,
      requestId: r.request_id,
      swimmerId: r.swimmer_id,
      instructorId: opt(r.instructor_id),
      lessonAt: wall(r.lesson_at),
      lengthMinutes: r.length_minutes,
      attendance: r.attendance,
      levelWorkedOn: r.level_worked_on,
      skills: r.skills ?? [],
      notes: r.notes,
      filledAt: r.filled_at,
      signedName: opt(r.signed_name),
      signedAt: opt(r.signed_at),
      signedVia: opt(r.signed_via),
      disputedAt: opt(r.disputed_at),
      disputeReason: opt(r.dispute_reason),
      voucherId: opt(r.voucher_id),
    })),
    charges: charges?.map((r) => ({
      familyId: r.family_id,
      memberId: r.member_id,
      requestId: r.request_id,
      lessonAt: r.lesson_at ? wall(r.lesson_at) : undefined,
      amountCents: r.amount_cents,
      description: r.description,
      billingMonth: r.billing_month,
      status: r.status,
      createdAt: r.created_at,
    })),
  };
}
