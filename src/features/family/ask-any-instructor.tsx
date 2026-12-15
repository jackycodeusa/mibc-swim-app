import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { font, Radius, Spacing } from '@/constants/theme';
import { createRequest } from '@/data/api';
import { Chips } from '@/features/lesson-records/chips';
import { useTheme } from '@/hooks/use-theme';
import type { BookingType, LessonLength, LessonType, Swimmer } from '@/types/booking';

/**
 * Ask for a lesson with any eligible instructor, instead of picking a time.
 * Instructors who teach the swimmer's level see it and can pick it up; a
 * manager approves it like any request.
 */
export function AskAnyInstructor({ familyId, swimmer }: { familyId: string; swimmer?: Swimmer }) {
  const theme = useTheme();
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
        path: swimmer.assignedInstructorId ? 'assigned-back-to-back' : repeats === 'recurring' ? 'waitlist-recurring' : 'waitlist-drop-in',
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
        Sent. Instructors who teach {swimmer?.name.split(' ')[0]}’s level can pick it up, then a manager reviews it. It shows under My
        requests.
      </ThemedText>
    );
  }

  return (
    <View style={styles.wrap}>
      <Chips
        options={[
          { value: 'one-time' as const, label: 'One time' },
          { value: 'recurring' as const, label: 'Every week' },
        ]}
        value={repeats}
        onChange={setRepeats}
      />
      <Chips
        options={[
          { value: '30', label: '30 min' },
          { value: '60', label: '60 min' },
        ]}
        value={String(length)}
        onChange={(v) => setLength(Number(v) as LessonLength)}
      />
      <Chips
        options={[
          { value: 'private' as const, label: 'Private' },
          { value: 'semi-private' as const, label: 'Semi-private' },
        ]}
        value={lessonType}
        onChange={setLessonType}
      />
      <TextInput
        value={times}
        onChangeText={setTimes}
        placeholder="Days and times that work, e.g. Tue or Thu after 4 PM"
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel="Days and times that work"
        style={[styles.input, { color: theme.text, borderColor: theme.backgroundSelected, backgroundColor: theme.background }]}
      />
      <Button title={busy ? 'Sending…' : 'Ask any eligible instructor'} disabled={busy || !swimmer} onPress={send} />
      {error && (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {error}
        </ThemedText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  input: {
    borderWidth: 1,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: 16,
    ...font(500),
  },
});
