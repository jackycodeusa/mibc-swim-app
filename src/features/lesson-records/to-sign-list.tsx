import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, EmptyState, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { disputeLessonRecord, getInstructors, getLessonRecords, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { formatLongDate } from '@/features/calendar/dates';
import { useTheme } from '@/hooks/use-theme';
import type { LessonRecord } from '@/types/booking';

const WEEK = 7 * 24 * 3600 * 1000;

/**
 * Lessons waiting for the parent's signature, and signatures made on the
 * instructor's phone in the last week (so the parent can say "Not me").
 * On the family home it is hidden when there's nothing to show. On the
 * "Lessons to sign" page (`emptyText` given) the top bar already names it, so
 * the first heading is left out and an empty list says `emptyText`.
 */
export function LessonsToSign({ familyId, emptyText }: { familyId: string; emptyText?: string }) {
  const { data: records } = useData(() => getLessonRecords({ familyId }), [familyId]);
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const { data: instructors } = useData(() => getInstructors());
  const [now] = useState(() => Date.now());
  const unsigned = records?.filter((x) => !x.signedAt) ?? [];
  const atPool =
    records?.filter((x) => x.signedVia === 'in-person' && x.signedAt && now - new Date(x.signedAt).getTime() < WEEK) ?? [];
  const ownPage = !!emptyText;
  if (ownPage && !records) {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        Loading…
      </ThemedText>
    );
  }
  if (unsigned.length === 0 && atPool.length === 0) {
    if (!emptyText || !records) return null;
    // "Nothing to sign. Your instructor's slips…" → a short title and a quieter line under it.
    const cut = emptyText.indexOf('. ');
    return cut < 0 ? (
      <EmptyState title={emptyText} />
    ) : (
      <EmptyState title={emptyText.slice(0, cut + 1)} hint={emptyText.slice(cut + 2)} />
    );
  }

  const swimmer = (x: LessonRecord) => swimmers?.find((s) => s.id === x.swimmerId)?.name ?? 'Lesson';
  const coach = (x: LessonRecord) => instructors?.find((i) => i.id === x.instructorId)?.name ?? 'your instructor';

  return (
    <>
      {unsigned.length > 0 && (
        <Section title={ownPage ? undefined : 'Lessons to sign'}>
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
        <Section title="Signed at the pool" hint="Signed on your instructor’s phone. If one wasn’t you, tap Not me.">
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
            maxLength={500}
            accessibilityLabel="What happened"
            style={[styles.input, { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.background }]}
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
