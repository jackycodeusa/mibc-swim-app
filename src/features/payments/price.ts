import { lessonPriceCents, type Instructor, type LessonLength, type LessonType } from '@/types/booking';

/**
 * What one swimmer's lesson costs, from the club's slip prices: the
 * instructor's tier (junior, or Aquatics Director / Coordinator), private or
 * semi-private, and the length.
 */
export function lessonPrice(
  instructor: Pick<Instructor, 'tier'> | undefined,
  lessonType: LessonType | undefined,
  minutes: LessonLength,
): { cents: number } {
  return { cents: lessonPriceCents(instructor?.tier, lessonType, minutes) };
}

export const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export const LESSON_TYPE_LABEL: Record<LessonType, string> = {
  private: 'Private',
  'semi-private': 'Semi-private',
};
