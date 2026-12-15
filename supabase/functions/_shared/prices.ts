/**
 * Lesson prices, copied from the club's paper slips (MIBC Private Swimming
 * Lesson, Billing & Timecard). Shared by the app and the Stripe Edge Function,
 * so the price a family sees is the price they are charged.
 *
 *                                  Private ½ hour   Semi-private ½ hour
 *   Junior Instructor (blue slip)   $40.00/person    $25.00/person
 *   Aquatics Director & Coordinator $50.00/person    $32.50/person
 *   (white slip)
 *
 * The slips only list ½-hour lessons. A 60-minute lesson is charged as two
 * half hours until the club gives a separate hour price.
 *
 * Keep public.lesson_price_cents() in supabase/schema.sql in step with this.
 */

export type PriceTier = 'junior' | 'director' | 'coordinator';
export type PricedLessonType = 'private' | 'semi-private';

/** Per person, per half hour, in cents. */
export const HALF_HOUR_PRICE_CENTS: Record<'junior' | 'aquatics-staff', Record<PricedLessonType, number>> = {
  junior: { private: 4000, 'semi-private': 2500 },
  'aquatics-staff': { private: 5000, 'semi-private': 3250 },
};

/** Price per person for one lesson, in cents. */
export function lessonPriceCents(
  tier: PriceTier | null | undefined,
  lessonType: PricedLessonType | null | undefined,
  minutes: number,
): number {
  const list = tier === 'director' || tier === 'coordinator' ? 'aquatics-staff' : 'junior';
  const perHalfHour = HALF_HOUR_PRICE_CENTS[list][lessonType === 'semi-private' ? 'semi-private' : 'private'];
  return Math.round(perHalfHour * Math.max(1, minutes / 30));
}

/** The two lines printed on a slip for this tier, e.g. Private ½ hour $40.00/person. */
export function priceList(tier: PriceTier | null | undefined) {
  return (['private', 'semi-private'] as const).map((type) => ({
    type,
    label: type === 'private' ? 'Private Lesson' : 'Semi-Private Lesson',
    cents: lessonPriceCents(tier, type, 30),
  }));
}
