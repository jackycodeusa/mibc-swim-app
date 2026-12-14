import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { disputeLessonRecord, getInstructors, getLessonRecords, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { formatLongDate } from '@/features/calendar/dates';
import { useTheme } from '@/hooks/use-theme';
import type { LessonRecord } from '@/types/booking';

const WEEK = 7 * 24 * 3600 * 1000;

/**
 * Family home: lessons waiting for the parent's signature, and signatures
 * made on the coach's phone in the last week (so the parent can say "Not me").
 * Hidden when there's nothing to show.
 */
export function LessonsToSign({ familyId, emptyText }: { familyId: string; emptyText?: string }) {
  const { data: records } = useData(() => getLessonRecords({ familyId }), [familyId]);
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const { data: instructors } = useData(() => getInstructors());
  const [now] = useState(() => Date.now());
  const unsigned = records?.filter((x) => !x.signedAt) ?? [];
  const atPool =
    records?.filter((x) => x.signedVia === 'in-person' && x.signedAt && now - new Date(x.signedAt).getTime() < WEEK) ?? [];
  if (unsigned.length === 0 && atPool.length === 0) {
    if (!emptyText || !records) return null;
    return (
      <Section title="Lessons to sign">
        <ThemedText type="small" themeColor="textSecondary">
          {emptyText}
        </ThemedText>
      </Section>
    );
  }

  const swimmer = (x: LessonRecord) => swimmers?.find((s) => s.id === x.swimmerId)?.name ?? 'Lesson';
  const coach = (x: LessonRecord) => instructors?.find((i) => i.id === x.instructorId)?.name ?? 'your instructor';

  return (
    <>
      {unsigned.length > 0 && (
        <Section title={`Lessons to sign (${unsigned.length})`} hint="Your instructor filled these in. Sign to confirm each lesson happened.">
          {unsigned.map((x) => (
            <Card key={x.id}>
              <ThemedText type="smallBold">
                {swimmer(x)}, {formatLongDate(x.lessonAt)}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                With {coach(x)}
                {x.skills.length ? `, ${x.skills.slice(0, 3).join(', ')}${x.skills.length > 3 ? '…' : ''}` : ''}
              </ThemedText>
              <Button
                title="Review and sign"
                onPress={() => router.push({ pathname: '/family/sign-lesson', params: { recordId: x.id } })}
              />
            </Card>
          ))}
        </Section>
      )}
      {atPool.length > 0 && (
        <Section title="Signed at the pool" hint="These were signed on your coach’s phone. If one wasn’t you, tap Not me.">
          {atPool.map((x) => (
            <SignedAtPool key={x.id} record={x} swimmerName={swimmer(x)} coachName={coach(x)} />
          ))}
        </Section>
      )}
    </>
  );
}

function SignedAtPool({ record, swimmerName, coachName }: { record: LessonRecord; swimmerName: string; coachName: string }) {
  const theme = useTheme();
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function report() {
    setBusy(true);
    setError(undefined);
    try {
      await disputeLessonRecord(record.id, reason);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <ThemedText type="smallBold">
        {swimmerName}, {formatLongDate(record.lessonAt)}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Signed by “{record.signedName}” on {coachName}’s phone
      </ThemedText>
      {record.disputedAt ? (
        <ThemedText type="small" style={{ color: theme.danger }}>
          You reported this. A manager will follow up.
        </ThemedText>
      ) : reporting ? (
        <View style={styles.report}>
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder="What happened? (optional)"
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel="What happened"
            style={[styles.input, { color: theme.text, borderColor: theme.backgroundSelected, backgroundColor: theme.background }]}
          />
          <Button title={busy ? 'Sending…' : 'Report: this wasn’t me'} disabled={busy} onPress={report} />
          <Button
            title="Cancel"
            variant="secondary"
            disabled={busy}
            onPress={() => {
              setReporting(false);
              setReason('');
              setError(undefined);
            }}
          />
          {error && (
            <ThemedText type="small" style={{ color: theme.danger }}>
              {error}
            </ThemedText>
          )}
        </View>
      ) : (
        <Button title="Not me" variant="secondary" onPress={() => setReporting(true)} />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  report: { gap: Spacing.two },
  input: {
    borderWidth: 1,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: 16,
  },
});
