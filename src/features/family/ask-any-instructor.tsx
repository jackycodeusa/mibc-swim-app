import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { createRequest } from '@/data/api';
import { Chips } from '@/features/lesson-records/chips';
import { ErrorText, Field, Labeled } from '@/features/manager/field';
import type { BookingType, LessonLength, LessonType, Swimmer } from '@/types/booking';

/**
 * Ask for a lesson with any eligible instructor, instead of picking a time.
 * Instructors who teach the swimmer's level see it and can pick it up; a
 * manager approves it like any request.
 */
export function AskAnyInstructor({ familyId, swimmer }: { familyId: string; swimmer?: Swimmer }) {
  const [length, setLength] = useState<LessonLength>(30);
  const [repeats, setRepeats] = useState<BookingType>('one-time');
  const [lessonType, setLessonType] = useState<LessonType>('private');
  const [times, setTimes] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string>();

  async function send() {
    if (!swimmer) return;
    if (!times.trim()) {
      setError('Tell the instructors which days and times work for you.');
      return;
    }
    setError(undefined);
    setBusy(true);
    try {
      await createRequest({
        familyId,
        swimmerId: swimmer.id,
        path: swimmer.assignedInstructorId
          ? 'assigned-back-to-back'
          : repeats === 'recurring'
            ? 'waitlist-recurring'
            : 'waitlist-drop-in',
        bookingType: repeats,
        lengthMinutes: length,
        lessonType,
        preferredTimes: times,
      });
      setSent(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <ThemedText type="small">
        Sent. Instructors who teach {swimmer?.name.split(' ')[0]}’s level can pick it up, then a manager reviews it. It shows
        under My requests.
      </ThemedText>
    );
  }

  return (
    <View style={styles.wrap}>
      <ThemedText type="small" themeColor="textSecondary">
        {swimmer ? `For ${swimmer.name.split(' ')[0]}. ` : ''}Any instructor who teaches their level can pick this up, then a
        manager approves it.
      </ThemedText>
      <Labeled label="How often">
        <Chips
          options={[
            { value: 'one-time' as const, label: 'One time' },
            { value: 'recurring' as const, label: 'Every week' },
          ]}
          value={repeats}
          onChange={setRepeats}
        />
      </Labeled>
      <Labeled label="Length">
        <Chips
          options={[
            { value: '30', label: '30 min' },
            { value: '60', label: '60 min' },
          ]}
          value={String(length)}
          onChange={(v) => setLength(Number(v) as LessonLength)}
        />
      </Labeled>
      <Labeled label="Lesson type">
        <Chips
          options={[
            { value: 'private' as const, label: 'Private' },
            { value: 'semi-private' as const, label: 'Semi-private' },
          ]}
          value={lessonType}
          onChange={setLessonType}
        />
      </Labeled>
      <Field label="Days and times that work" value={times} onChangeText={setTimes} placeholder="Tue or Thu after 4 PM" maxLength={300} />
      <Button title={busy ? 'Sending…' : 'Send request'} disabled={busy || !swimmer} onPress={send} />
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
});
