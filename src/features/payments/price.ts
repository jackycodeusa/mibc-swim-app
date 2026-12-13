import { LESSON_PRICES, SAMPLE_PRICES_CENTS, type LessonLength } from '@/types/booking';

/** What a lesson costs, and whether it's still the sample price. */
export function lessonPrice(minutes: LessonLength): { cents: number; sample: boolean } {
  const real = LESSON_PRICES[minutes];
  return real === null ? { cents: SAMPLE_PRICES_CENTS[minutes], sample: true } : { cents: Math.round(real * 100), sample: false };
}

export const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;
