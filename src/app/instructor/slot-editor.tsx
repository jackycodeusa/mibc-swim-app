import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';

import { Button, Card, formatWhen, Screen, Section } from '@/components/basics';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { font, Radius, Spacing, Tint, TintText } from '@/constants/theme';
import { createSlot, getInstructor, getSlots } from '@/data/api';
import { useData } from '@/data/use-data';
import { SAMPLE_INSTRUCTOR_ID } from '@/data/session';
import { useSession } from '@/features/auth/session';
import {
  firstOverlap,
  parseSlotForm,
  POOL_CLOSE,
  POOL_OPEN,
  type SlotFormErrors,
  type SlotFormValues,
} from '@/features/instructor/slot-form';
import { useTheme } from '@/hooks/use-theme';
import { dollars, lessonPrice } from '@/features/payments/price';
import { occurrences, shortDay } from '@/features/scheduling/series';
import type { BookingType, LessonLength, LessonType } from '@/types/booking';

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
      router.back();
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const inputStyle = [
    styles.input,
    { color: theme.text, borderColor: theme.backgroundSelected, backgroundColor: theme.background },
  ];
  const preview = parseSlotForm(values, instructorId);

  return (
    <Screen>
      <ThemedText themeColor="textSecondary">
        Open a lesson time. Families who can book with you will see it right away.
      </ThemedText>

      <Section title="Repeats">
        <Segment<BookingType>
          options={[
            { value: 'one-time', label: 'One time' },
            { value: 'recurring', label: 'Every week' },
          ]}
          value={values.bookingType ?? 'one-time'}
          onChange={(v) => set('bookingType', v)}
        />
      </Section>

      <Section title={values.bookingType === 'recurring' ? 'First lesson date' : 'Date'}>
        <TextInput
          style={inputStyle}
          value={values.date}
          onChangeText={(t) => set('date', t)}
          placeholder="2027-01-16"
          placeholderTextColor={theme.textSecondary}
          keyboardType="numbers-and-punctuation"
          autoCorrect={false}
          accessibilityLabel="Date, YYYY-MM-DD"
        />
        {errors.date && <ErrorText>{errors.date}</ErrorText>}
      </Section>

      {values.bookingType === 'recurring' && (
        <Section title="Last lesson date">
          <TextInput
            style={inputStyle}
            value={values.endDate}
            onChangeText={(t) => set('endDate', t)}
            placeholder="2027-03-10"
            placeholderTextColor={theme.textSecondary}
            keyboardType="numbers-and-punctuation"
            autoCorrect={false}
            accessibilityLabel="Last lesson date, YYYY-MM-DD"
          />
          <ThemedText type="small" themeColor="textSecondary">
            The same day and time every week, Pacific Time. You can change or skip one week later.
          </ThemedText>
          {errors.endDate && <ErrorText>{errors.endDate}</ErrorText>}
        </Section>
      )}

      <Section title="Start time">
        <TextInput
          style={inputStyle}
          value={values.time}
          onChangeText={(t) => set('time', t)}
          placeholder="16:30"
          placeholderTextColor={theme.textSecondary}
          keyboardType="numbers-and-punctuation"
          autoCorrect={false}
          accessibilityLabel="Start time, 24-hour"
        />
        <ThemedText type="small" themeColor="textSecondary">
          24-hour time, between {POOL_OPEN} and {POOL_CLOSE}.
        </ThemedText>
        {errors.time && <ErrorText>{errors.time}</ErrorText>}
      </Section>

      <Section title="Length">
        <ThemedView style={styles.segment}>
          {([30, 60] as LessonLength[]).map((len) => {
            const selected = values.lengthMinutes === len;
            return (
              <PressScale
                key={len}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => set('lengthMinutes', len)}
                containerStyle={{ flex: 1 }}
                style={[styles.segmentItem, { borderColor: Tint }, selected && { backgroundColor: Tint }]}>
                <ThemedText style={selected ? styles.segmentTextSelected : styles.segmentText}>{len} min</ThemedText>
              </PressScale>
            );
          })}
        </ThemedView>
      </Section>

      <Section title="Lesson type">
        <Segment<LessonType>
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

      {preview.ok && (
        <Card>
          <ThemedText type="smallBold">{formatWhen(preview.slot.start)}</ThemedText>
          <ThemedText type="small">
            {preview.slot.lengthMinutes} min · {preview.slot.lessonType === 'semi-private' ? 'semi-private' : 'private'} ·{' '}
            {preview.slot.bookingType === 'recurring' ? `weekly, ${occurrences(preview.slot).length} lessons` : 'one-time'}
            {preview.slot.note ? ` · ${preview.slot.note}` : ''}
          </ThemedText>
          {preview.slot.bookingType === 'recurring' && (
            <ThemedText type="small" themeColor="textSecondary">
              {occurrences(preview.slot)
                .map((o) => shortDay(o.start))
                .join(' · ')}
            </ThemedText>
          )}
        </Card>
      )}

      {saveError && <ErrorText>{saveError}</ErrorText>}
      <Button
        title={saving ? 'Saving…' : values.bookingType === 'recurring' ? 'Open this weekly time' : 'Open this slot'}
        onPress={save}
        disabled={saving}
      />
      <Button title="Cancel" variant="secondary" onPress={() => router.back()} />
    </Screen>
  );
}

function Segment<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <ThemedView style={styles.segment}>
      {options.map((o) => {
        const selected = value === o.value;
        return (
          <PressScale
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            containerStyle={{ flex: 1 }}
            style={[styles.segmentItem, { borderColor: Tint }, selected && { backgroundColor: Tint }]}>
            <ThemedText style={selected ? styles.segmentTextSelected : styles.segmentText}>{o.label}</ThemedText>
          </PressScale>
        );
      })}
    </ThemedView>
  );
}

function ErrorText({ children }: { children: string }) {
  return (
    <ThemedText type="small" style={styles.error}>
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
  segment: { flexDirection: 'row', gap: Spacing.two },
  segmentItem: {
    flex: 1,
    borderWidth: 1,
    borderRadius: Radius.button,
    paddingVertical: Spacing.two,
    alignItems: 'center',
  },
  segmentText: { color: TintText },
  segmentTextSelected: { color: '#ffffff', fontWeight: 600 },
  error: { color: '#B4483C' },
});
