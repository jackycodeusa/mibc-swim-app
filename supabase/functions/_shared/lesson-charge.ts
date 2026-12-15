/**
 * What a request costs by card: the price per lesson (from the instructor's
 * tier, private or semi-private, and the length) times the number of lesson
 * dates. A weekly series is charged per date, counted by the database
 * (public.occurrences_of: moved weeks count, skipped weeks don't), the same
 * way charge_to_member_account() adds one member charge per date.
 *
 * Used by create-checkout (to set the Stripe quantity) and stripe-webhook (to
 * check Stripe charged exactly that). Needs the service role client.
 */
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { lessonPriceCents } from './prices.ts';

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

export interface LessonCharge {
  unitCents: number;
  lessons: number;
  totalCents: number;
  slot: Row | null;
  instructor: Row | null;
}

export async function lessonCharge(admin: SupabaseClient, q: Row): Promise<LessonCharge> {
  const { data: slot } = await admin.from('slots').select('*').eq('id', q.slot_id ?? '').maybeSingle();
  const { data: instructor } = await admin
    .from('instructors')
    .select('name, tier')
    .eq('id', q.instructor_id ?? slot?.instructor_id ?? '')
    .maybeSingle();
  const unitCents = lessonPriceCents(instructor?.tier, q.lesson_type, Number(q.length_minutes));
  let lessons = 1;
  if (slot) {
    const { data: dates, error } = await admin.rpc('occurrences_of', {
      p_start: slot.start_at,
      p_len: slot.length_minutes,
      p_type: slot.booking_type,
      p_rec: slot.recurrence,
    });
    if (error) throw new Error(`occurrences_of: ${error.message}`);
    lessons = Math.max(1, (dates as unknown[] | null)?.length ?? 1);
  }
  return { unitCents, lessons, totalCents: unitCents * lessons, slot, instructor };
}
