import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';

import { Button, Card, formatWhen, Screen } from '@/components/basics';
import { Fact, Segmented, SelectMenu } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { FadeInSoft } from '@/components/motion';
import { font, Motion, Radius, Spacing } from '@/constants/theme';
import { createSlot, getInstructor, getSlots } from '@/data/api';
import { useData } from '@/data/use-data';
import { SAMPLE_INSTRUCTOR_ID } from '@/data/session';
import { useSession } from '@/features/auth/session';
import {
  firstOverlap,
  isRealDate,
  parseSlotForm,
  POOL_CLOSE,
  POOL_OPEN,
  startTimeOptions,
  twelveHour,
  type SlotFormErrors,
  type SlotFormValues,
} from '@/features/instructor/slot-form';
import { ErrorText, Labeled } from '@/features/manager/field';
import { DateField } from '@/features/calendar/date-field';
import { pacificToday } from '@/features/calendar/dates';
import { useTheme } from '@/hooks/use-theme';
import { dollars, lessonPrice } from '@/features/payments/price';
import { occurrences, shortDay } from '@/features/scheduling/series';
import type { BookingType, LessonLength, LessonType } from '@/types/booking';
import { goBack } from '@/features/navigation/go';

/**
 * Instructor opens a lesson time that families can request: one time, or the
 * same time every week between a start and an end date (weekly availability).
 * Every week of a series is checked against the instructor's other lessons.
 */
export default function SlotEditor() {
  const theme = useTheme();
  const session = useSession();
  const instructorId = session?.role === 'instructor' ? session.accountId : SAMPLE_INSTRUCTOR_ID;
  const [values, setValues] = useState<SlotFormValues>({
    date: '',
    time: '',
    lengthMinutes: 30,
    note: '',
    bookingType: 'one-time',
    endDate: '',
    lessonType: 'private',
  });
  const { data: me } = useData(() => getInstructor(instructorId), [instructorId]);
  const [errors, setErrors] = useState<SlotFormErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();

  const set = <K extends keyof SlotFormValues>(key: K, value: SlotFormValues[K]) => {
    const next = { ...values, [key]: value };
    // A longer lesson can push the picked start time past closing. That time is
    // no longer in the list, so clear it rather than keep a value the picker
    // can't show.
    if (key === 'lengthMinutes' && next.time && !startTimeOptions(next.lengthMinutes).some((o) => o.value === next.time)) {
      next.time = '';
    }
    setValues(next);
    // A fixed answer loses its message at once. Problems not shown yet still wait for the button.
    const result = parseSlotForm(next, instructorId);
    const left: SlotFormErrors = result.ok ? {} : result.errors;
    setErrors((shown) => Object.fromEntries(Object.keys(shown).map((k) => [k, left[k as keyof SlotFormValues]])));
  };

  async function save() {
    setSaveError(undefined);
    const result = parseSlotForm(values, instructorId);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const mine = await getSlots({ instructorId });
      const clash = firstOverlap(result.slot, mine);
      if (clash) {
        setErrors({ time: `This overlaps one of your existing slots on ${shortDay(clash.start)}.` });
        return;
      }
      await createSlot(result.slot);
      goBack('/instructor');
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const weekly = values.bookingType === 'recurring';
  const preview = parseSlotForm(values, instructorId);

  const timeOptions = startTimeOptions(values.lengthMinutes);
  return (
    <Screen>
      <Animated.View entering={FadeInSoft}>
        <ThemedText themeColor="textSecondary">Families who can book with you see it right away.</ThemedText>
      </Animated.View>

      <Animated.View entering={FadeInSoft}>
        <Card>
          <View style={styles.form}>
            <Labeled label="How often">
              <Segmented<BookingType>
                options={[
                  { value: 'one-time', label: 'One time' },
                  { value: 'recurring', label: 'Every week' },
                ]}
                value={values.bookingType ?? 'one-time'}
                onChange={(v) => set('bookingType', v)}
              />
            </Labeled>

            <View style={styles.pair}>
              <View style={styles.half}>
                <DateField
                  label={weekly ? 'First lesson' : 'Date'}
                  value={values.date}
                  min={pacificToday()}
                  onChange={(d) => set('date', d)}
                />
                <ErrorText>{errors.date}</ErrorText>
              </View>
              {weekly && (
                <View style={styles.half}>
                  <DateField
                    label="Last lesson"
                    value={values.endDate ?? ''}
                    min={isRealDate(values.date) ? values.date : pacificToday()}
                    onChange={(d) => set('endDate', d)}
                  />
                  <ErrorText>{errors.endDate}</ErrorText>
                </View>
              )}
            </View>
            {weekly && (
              <ThemedText type="small" themeColor="textSecondary">
                The same day and time every week. You can move or skip a single week later.
              </ThemedText>
            )}

            <Labeled
              label="Start time"
              hint={`Pool hours are ${twelveHour(POOL_OPEN)} to ${twelveHour(POOL_CLOSE)}, Pacific Time.`}>
              <SelectMenu
                title="Start time"
                placeholder="Pick a start time"
                searchPlaceholder="Type a time, like 4:30"
                options={timeOptions}
                value={values.time || undefined}
                onChange={(t) => set('time', t)}
              />
              <ErrorText>{errors.time}</ErrorText>
            </Labeled>

            <Labeled label="Length">
              <Segmented<'30' | '60'>
                options={[
                  { value: '30', label: '30 minutes' },
                  { value: '60', label: '60 minutes' },
                ]}
                value={String(values.lengthMinutes) as '30' | '60'}
                onChange={(v) => set('lengthMinutes', Number(v) as LessonLength)}
              />
            </Labeled>

            <Labeled
              label="Lesson type"
              hint={`${values.lessonType === 'semi-private' ? 'Two swimmers share it. ' : ''}${dollars(lessonPrice(me, values.lessonType, values.lengthMinutes).cents)} per person.`}>
              <Segmented<LessonType>
                options={[
                  { value: 'private', label: 'Private' },
                  { value: 'semi-private', label: 'Semi-private' },
                ]}
                value={values.lessonType ?? 'private'}
                onChange={(v) => set('lessonType', v)}
              />
            </Labeled>

            <Labeled label="Note for families (optional)">
              <TextInput
                style={[styles.input, { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.background }]}
                value={values.note}
                onChangeText={(t) => set('note', t)}
                placeholder="Good for beginners"
                placeholderTextColor={theme.textSecondary}
                accessibilityLabel="Note for families, optional"
                maxLength={120}
              />
              <ErrorText>{errors.note}</ErrorText>
            </Labeled>
          </View>
        </Card>
      </Animated.View>

      {preview.ok && (
        <Animated.View entering={FadeInSoft} layout={LinearTransition.duration(Motion.menu)}>
          <Card>
            <ThemedText type="smallBold">{formatWhen(preview.slot.start)}</ThemedText>
            <Fact label="Length" value={`${preview.slot.lengthMinutes} minutes`} />
            <Fact label="Lesson" value={preview.slot.lessonType === 'semi-private' ? 'Semi-private' : 'Private'} />
            <Fact
              label="Repeats"
              value={
                preview.slot.bookingType === 'recurring' ? `Every week, ${occurrences(preview.slot).length} lessons` : 'One time'
              }
            />
            <Fact label="Note" value={preview.slot.note} />
            {preview.slot.bookingType === 'recurring' && (
              <Fact
                label="Dates"
                value={occurrences(preview.slot)
                  .map((o) => shortDay(o.start).replace(/^\w+, /, ''))
                  .join(', ')}
              />
            )}
          </Card>
        </Animated.View>
      )}

      <ErrorText>{saveError}</ErrorText>
      <Button title={saving ? 'Saving…' : weekly ? 'Open this weekly time' : 'Open this time'} onPress={save} disabled={saving} />
      <Button title="Cancel" variant="secondary" onPress={() => goBack('/instructor')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.one,
    fontSize: 16,
    ...font(500),
  },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  form: { gap: Spacing.three },
  half: { flexGrow: 1, flexBasis: 220, gap: Spacing.one },
});
