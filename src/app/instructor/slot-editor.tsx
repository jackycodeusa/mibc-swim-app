import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';

import { Button, Card, formatWhen, Screen, Section } from '@/components/basics';
import { Fact, Segmented, SelectMenu } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { FadeInSoft } from '@/components/motion';
import { Colors, font, Motion, Radius, Spacing } from '@/constants/theme';
import { createSlot, getInstructor, getSlots } from '@/data/api';
import { useData } from '@/data/use-data';
import { SAMPLE_INSTRUCTOR_ID } from '@/data/session';
import { useSession } from '@/features/auth/session';
import {
  firstOverlap,
  parseSlotForm,
  POOL_CLOSE,
  POOL_OPEN,
  startTimeOptions,
  twelveHour,
  typeUsDate,
  usFromIsoDate,
  type SlotFormErrors,
  type SlotFormValues,
} from '@/features/instructor/slot-form';
import { useTheme } from '@/hooks/use-theme';
import { dollars, lessonPrice } from '@/features/payments/price';
import { occurrences, shortDay } from '@/features/scheduling/series';
import type { BookingType, LessonLength, LessonType } from '@/types/booking';

/** Back to the last screen, or the home screen when opened from a link with nothing to go back to. */
const goBack = () => (router.canGoBack() ? router.back() : router.replace('/instructor'));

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

  const set = <K extends keyof SlotFormValues>(key: K, value: SlotFormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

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
      goBack();
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const inputStyle = [
    styles.input,
    { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.background },
  ];
  const preview = parseSlotForm(values, instructorId);

  const timeOptions = startTimeOptions();
  return (
    <Screen>
      <Animated.View entering={FadeInSoft}>
        <ThemedText themeColor="textSecondary">
          Families who can book with you see it right away.
        </ThemedText>
      </Animated.View>

      <Step index={1}>
        <Section title="Repeats">
          <Segmented<BookingType>
            options={[
              { value: 'one-time', label: 'One time' },
              { value: 'recurring', label: 'Every week' },
            ]}
            value={values.bookingType ?? 'one-time'}
            onChange={(v) => set('bookingType', v)}
          />
        </Section>
      </Step>

      <Step index={2}>
        <Section title={values.bookingType === 'recurring' ? 'First lesson date' : 'Date'}>
          <TextInput
            style={inputStyle}
            value={values.date}
            onChangeText={(t) => set('date', typeUsDate(t))}
            placeholder="MM/DD/YYYY"
            placeholderTextColor={theme.textSecondary}
            keyboardType="number-pad"
            maxLength={10}
            autoCorrect={false}
            accessibilityLabel="Date, month/day/year"
          />
          {errors.date && <ErrorText>{errors.date}</ErrorText>}
        </Section>
      </Step>

      {values.bookingType === 'recurring' && (
        <Animated.View entering={FadeInSoft}>
          <Section title="Last lesson date">
            <TextInput
              style={inputStyle}
              value={values.endDate}
              onChangeText={(t) => set('endDate', typeUsDate(t))}
              placeholder="MM/DD/YYYY"
              placeholderTextColor={theme.textSecondary}
              keyboardType="number-pad"
              maxLength={10}
              autoCorrect={false}
              accessibilityLabel="Last lesson date, month/day/year"
            />
            <ThemedText type="small" themeColor="textSecondary">
              The same day and time every week, Pacific Time. You can change or skip one week later.
            </ThemedText>
            {errors.endDate && <ErrorText>{errors.endDate}</ErrorText>}
          </Section>
        </Animated.View>
      )}

      <Step index={3}>
        <Section title="Start time">
          <SelectMenu
            title="Start time"
            placeholder="Pick a start time"
            searchPlaceholder="Type a time, like 4:30"
            options={timeOptions}
            value={values.time || undefined}
            onChange={(t) => set('time', t)}
          />
          <ThemedText type="small" themeColor="textSecondary">
            Between {twelveHour(POOL_OPEN)} and {twelveHour(POOL_CLOSE)}.
          </ThemedText>
          {errors.time && <ErrorText>{errors.time}</ErrorText>}
        </Section>
      </Step>

      <Step index={4}>
        <Section title="Length">
          <Segmented<'30' | '60'>
            options={[
              { value: '30', label: '30 minutes' },
              { value: '60', label: '60 minutes' },
            ]}
            value={String(values.lengthMinutes) as '30' | '60'}
            onChange={(v) => set('lengthMinutes', Number(v) as LessonLength)}
          />
        </Section>
      </Step>

      <Step index={5}>
        <Section title="Lesson type">
          <Segmented<LessonType>
            options={[
              { value: 'private', label: 'Private (1 swimmer)' },
              { value: 'semi-private', label: 'Semi-private (2)' },
            ]}
            value={values.lessonType ?? 'private'}
            onChange={(v) => set('lessonType', v)}
          />
          <ThemedText type="small" themeColor="textSecondary">
            {dollars(lessonPrice(me, values.lessonType, values.lengthMinutes).cents)} per person, from your slip’s price list.
          </ThemedText>
        </Section>
      </Step>

      <Step index={6}>
        <Section title="Note for families (optional)">
          <TextInput
            style={inputStyle}
            value={values.note}
            onChangeText={(t) => set('note', t)}
            placeholder="Good for beginners"
            placeholderTextColor={theme.textSecondary}
            maxLength={120}
          />
          {errors.note && <ErrorText>{errors.note}</ErrorText>}
        </Section>
      </Step>

      {preview.ok && (
        <Animated.View entering={FadeInSoft} layout={LinearTransition.duration(Motion.menu)}>
          <Card>
            <ThemedText type="smallBold">{formatWhen(preview.slot.start)}</ThemedText>
            <Fact label="Length" value={`${preview.slot.lengthMinutes} minutes`} />
            <Fact label="Lesson" value={preview.slot.lessonType === 'semi-private' ? 'Semi-private' : 'Private'} />
            <Fact
              label="Repeats"
              value={preview.slot.bookingType === 'recurring' ? `Every week, ${occurrences(preview.slot).length} lessons` : 'One time'}
            />
            <Fact label="Note" value={preview.slot.note} />
            {preview.slot.bookingType === 'recurring' && (
              <Fact label="Dates" value={occurrences(preview.slot).map((o) => usFromIsoDate(o.start)).join(', ')} />
            )}
          </Card>
        </Animated.View>
      )}

      {saveError && <ErrorText>{saveError}</ErrorText>}
      <Button
        title={saving ? 'Saving…' : values.bookingType === 'recurring' ? 'Open this weekly time' : 'Open this slot'}
        onPress={save}
        disabled={saving}
      />
      <Button title="Cancel" variant="secondary" onPress={goBack} />
    </Screen>
  );
}

/** Each part of the form fades in together when the screen opens. */
function Step({ index, children }: { index: number; children: ReactNode }) {
  return <Animated.View entering={FadeInSoft}>{children}</Animated.View>;
}

function ErrorText({ children }: { children: string }) {
  return (
    <ThemedText role="alert" type="small" style={styles.error}>
      {children}
    </ThemedText>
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
  error: { color: Colors.light.danger },
});
