/**
 * What a request costs by card: the price per lesson (from the instructor's
 * tier, private or semi-private, and the length) times the number of lesson
 * dates still ahead. A weekly series is charged per date that starts after
 * `since`, counted by the database (public.lesson_dates_left: moved weeks
 * count, skipped weeks and weeks already gone by don't), the same way
 * charge_to_member_account() adds one member charge per date still ahead.
 * `lessons` is 0 when every date has passed: there is nothing to pay for.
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

export async function lessonCharge(admin: SupabaseClient, q: Row, since: Date = new Date()): Promise<LessonCharge> {
  const { data: slot } = await admin.from('slots').select('*').eq('id', q.slot_id ?? '').maybeSingle();
  const { data: instructor } = await admin
    .from('instructors')
    .select('name, tier')
    .eq('id', q.instructor_id ?? slot?.instructor_id ?? '')
    .maybeSingle();
  const unitCents = lessonPriceCents(instructor?.tier, q.lesson_type, Number(q.length_minutes));
  let lessons = 1;
  if (slot) {
    const { data: left, error } = await admin.rpc('lesson_dates_left', {
      p_start: slot.start_at,
      p_len: slot.length_minutes,
      p_type: slot.booking_type,
      p_rec: slot.recurrence,
      p_since: since.toISOString(),
    });
    if (error) throw new Error(`lesson_dates_left: ${error.message}`);
    lessons = Number(left ?? 0);
  }
  return { unitCents, lessons, totalCents: unitCents * lessons, slot, instructor };
}
