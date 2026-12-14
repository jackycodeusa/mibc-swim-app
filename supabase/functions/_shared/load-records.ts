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

export async function loadRecordSources(admin: SupabaseClient): Promise<RecordSources> {
  // Supabase returns at most 1,000 rows per request, so read in pages.
  const PAGE = 1000;
  const pages = async (table: string) => {
    const rows: Row[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await admin.from(table).select('*').order('id').range(from, from + PAGE - 1);
      if (error) return { rows, error };
      rows.push(...(data as Row[]));
      if (!data || data.length < PAGE) return { rows, error: null };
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
