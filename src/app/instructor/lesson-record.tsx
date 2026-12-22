import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Disclosure, PageHeader, Screen, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { CANCEL_HOURS } from '@/constants/club';
import { Radius, Spacing } from '@/constants/theme';
import { getFamily, getInstructors, getLessonRecords, getRequests, getSlots, getSwimmers, saveLessonRecord } from '@/data/api';
import { LessonSlip, slipMembers, slipNotes, slipSignatures, type SlipMember } from '@/features/lesson-records/lesson-slip';
import { useData } from '@/data/use-data';
import { useSession } from '@/features/auth/session';
import { formatLongDate, formatShortTime, lessonStarted } from '@/features/calendar/dates';
import { LEVEL_LABEL, useKindColors } from '@/features/calendar/events';
import { Chips } from '@/features/lesson-records/chips';
import { defaultLessonDate, lessonDates } from '@/features/lesson-records/occurrences';
import { bookedSince, bookingCovers } from '@/features/lesson-records/slips';
import { occurrences } from '@/features/scheduling/series';
import { QrCode } from '@/features/lesson-records/qr-code';
import { SignForm } from '@/features/lesson-records/sign-form';
import { LoadError } from '@/features/records/load-error';
import { signLink } from '@/features/lesson-records/sign-link';
import { useTheme } from '@/hooks/use-theme';
import {
  LESSON_SKILLS,
  type Attendance,
  type Instructor,
  type LessonRecord,
  type Request,
  type SwimLevel,
  type Swimmer,
} from '@/types/booking';
import { goBack } from '@/features/navigation/go';

const LEVELS = (['beginner', 'intermediate', 'advanced', 'swim-team'] as const).map((value) => ({
  value,
  label: LEVEL_LABEL[value],
}));
const SKILLS = LESSON_SKILLS.map((s) => ({ value: s as string, label: s }));
const ATTENDANCE = [
  { value: 'attended' as const, label: 'Attended' },
  { value: 'no-show' as const, label: 'Didn’t come' },
];

/**
 * The after-lesson record, replacing the paper slip. Date, swimmer, level and
 * length are already filled in from the booking, and last time's skills are
 * ticked, so most lessons take a few taps. Then the e-signature page shows the
 * slip itself (blue for junior instructors, white for the Aquatics Director and
 * Coordinator): the instructor signs their side, and the parent signs theirs
 * here or in their own app.
 */
export default function LessonRecordScreen() {
  const { requestId, lessonAt } = useLocalSearchParams<{ requestId: string; lessonAt?: string }>();
  const instructorId = useSession()?.accountId ?? '';
  const { data: requests, error } = useData(() => getRequests({ instructorId }), [instructorId]);
  const request = requests?.find((r) => r.id === requestId);
  const { data: slots } = useData(() => getSlots({ instructorId }), [instructorId]);
  const { data: swimmers } = useData(() => getSwimmers());
  const { data: instructors } = useData(() => getInstructors());
  const { data: family } = useData(() => (request ? getFamily(request.familyId) : Promise.resolve(undefined)), [request?.familyId]);
  const { data: records } = useData(() => getLessonRecords({ requestId }), [requestId]);
  const [picked, setPicked] = useState<string>();
  // Everyone in this lesson (a semi-private lesson has two swimmers on one slip).
  const together = useMemo(
    () =>
      (requests ?? []).filter(
        (r) => r.slotId === request?.slotId && ['pending', 'approved', 'confirmed'].includes(r.status),
      ),
    [requests, request?.slotId],
  );
  const familyIds = [...new Set(together.map((r) => r.familyId))].join(',');
  const { data: families } = useData(
    () => Promise.all(familyIds.split(',').filter(Boolean).map((id) => getFamily(id))),
    [familyIds],
  );

  const slot = slots?.find((s) => s.id === request?.slotId);
  const swimmer = swimmers?.find((s) => s.id === request?.swimmerId);
  const instructor = instructors?.find((i) => i.id === instructorId);
  // Only the dates this booking covers: weeks of a series before the family
  // booked it get no slip.
  const dates = useMemo(() => {
    if (!slot) return [];
    const all = lessonDates(slot);
    if (!request) return all;
    const since = bookedSince(request);
    const covered = all.filter((d) => bookingCovers(request, d));
    if (covered.length) return covered;
    const next = occurrences(slot).find((o) => o.start.slice(0, 19) >= since);
    return next ? [next.start] : all.slice(-1);
  }, [slot, request]);
  const members = slipMembers(
    [request, ...together.filter((r) => r.id !== request?.id)].filter((r): r is Request => !!r),
    families ?? [],
    swimmers ?? [],
  );
  const date = picked ?? (lessonAt && dates.includes(lessonAt) ? lessonAt : dates.length ? defaultLessonDate(dates) : undefined);

  // Loaded, but the lesson, its time or its swimmer is gone: say so instead of loading forever.
  const missing = !!requests && !!slots && (!request || !slot || !date || (!!swimmers && !swimmer));
  if (!request || !slot || !date || !records || !swimmer) {
    return (
      <Screen>
        {!requests && error ? (
          <LoadError what="This lesson" error={error} />
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            {missing ? 'This lesson was not found.' : 'Loading…'}
          </ThemedText>
        )}
        {missing && <Button title="Back" variant="secondary" onPress={() => goBack('/instructor')} />}
      </Screen>
    );
  }

  const shortDate = new Date(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

  return (
    <Screen>
      <PageHeader
        title={`${swimmer.name}, ${shortDate}`}
        subtitle={`${formatShortTime(date)}, ${request.lengthMinutes} min, Parent: ${family?.guardianName ?? '…'}`}
      />

      {dates.length > 1 && (
        <Section title="Which lesson?">
          <Chips
            options={dates.slice(0, 8).map((d) => ({
              value: d,
              label: new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
            }))}
            value={date}
            onChange={setPicked}
          />
        </Section>
      )}

      <RecordForDate
        key={date}
        date={date}
        request={request}
        swimmer={swimmer}
        instructor={instructor}
        guardianName={family?.guardianName}
        records={records}
        members={members}
      />
    </Screen>
  );
}

/** The form, then the signature, for one lesson date. Starts filled in from the saved record or last time. */
function RecordForDate({
  date,
  request,
  swimmer,
  instructor,
  guardianName,
  records,
  members,
}: {
  date: string;
  request: Request;
  swimmer: Swimmer;
  instructor?: Instructor;
  guardianName?: string;
  records: LessonRecord[];
  members: SlipMember[];
}) {
  const theme = useTheme();
  const { booked } = useKindColors();
  const instructorName = instructor?.name;
  const record = records.find((x) => x.lessonAt === date);
  const last = records.find((x) => x.lessonAt < date);
  const [attendance, setAttendance] = useState<Attendance>(record?.attendance ?? 'attended');
  const [level, setLevel] = useState<SwimLevel>(
    record?.levelWorkedOn ?? last?.levelWorkedOn ?? swimmer.assessedLevel ?? swimmer.parentEstimatedLevel,
  );
  const [skills, setSkills] = useState<string[]>(record?.skills ?? last?.skills ?? []);
  const [notes, setNotes] = useState(record?.notes ?? '');
  const [step, setStep] = useState<'fill' | 'sign' | 'sent'>(record ? 'sign' : 'fill');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const statement = `I confirm ${swimmer.name} had a ${request.lengthMinutes}-minute swim lesson with ${
    instructorName ?? 'their instructor'
  } on ${formatLongDate(date)}, and I understand the ${CANCEL_HOURS}-hour cancellation policy.`;

  const slip = (extra: { instructorSignHere?: React.ReactNode; memberSignHere?: React.ReactNode } = {}) =>
    record && (
      <LessonSlip
        tier={instructor?.tier}
        date={record.lessonAt}
        members={members}
        lessonType={record.lessonType ?? request.lessonType}
        lengthMinutes={record.lengthMinutes}
        instructorName={instructorName}
        notes={slipNotes(record)}
        instructorSignature={slipSignatures(record).instructor}
        memberSignature={slipSignatures(record).member}
        {...extra}
      />
    );

  async function save() {
    setError(undefined);
    setBusy(true);
    try {
      await saveLessonRecord({
        requestId: request.id,
        lessonAt: date,
        attendance,
        levelWorkedOn: level,
        skills: attendance === 'attended' ? skills : [],
        notes,
      });
      setStep('sign');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (record?.signedAt && record.instructorSignedAt) {
    return (
      <>
        <ThemedText type="smallBold" style={{ color: booked.text }}>
          Signed by both sides and complete
        </ThemedText>
        {slip()}
        <Button title="Done" onPress={() => goBack('/instructor?section=saved-slips')} />
      </>
    );
  }

  if (!record && !lessonStarted(date)) {
    return (
      <Card>
        <ThemedText type="smallBold">This lesson hasn’t happened yet</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          You can fill out the slip once it starts, on {formatLongDate(date)} at {formatShortTime(date)}.
        </ThemedText>
        <Button title="Back" variant="secondary" onPress={() => goBack('/instructor?section=saved-slips')} />
      </Card>
    );
  }

  if (step === 'sent') {
    return (
      <Card>
        <ThemedText type="smallBold">Sent to {guardianName ?? 'the parent'}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          It’s waiting in their app under “Lessons to sign”. It shows as signed here once they sign.
        </ThemedText>
        <Button title="Done" onPress={() => goBack('/instructor?section=saved-slips')} />
      </Card>
    );
  }

  if (step === 'sign' && record) {
    const iSigned = !!record.instructorSignedAt;
    return (
      <>
        <Section
          title="E-signature"
          hint={iSigned ? 'You signed. Now the parent signs their side.' : 'Check the slip, then sign your side first.'}>
          {slip({
            instructorSignHere: (
              <SignForm recordId={record.id} signer="instructor" defaultName={instructorName ?? ''} />
            ),
            memberSignHere: record.signedAt ? undefined : (
              <ThemedText type="small" themeColor="textSecondary" style={styles.slipHint}>
                {iSigned ? 'Waiting for the member to sign (see below).' : 'The member signs after you.'}
              </ThemedText>
            ),
          })}
        </Section>
        {!record.signedAt && !iSigned && (
          <Button title="Edit lesson details" variant="secondary" onPress={() => setStep('fill')} />
        )}
        {iSigned && !record.signedAt && (
          <>
        <Section title="Parent signs on their phone" hint="They point their phone camera at this code and sign in their own app.">
          <Card>
            <View style={styles.qr}>
              <QrCode value={signLink(record.id)} />
              <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
                Waiting for {guardianName ?? 'the parent'} to sign. This page updates by itself.
              </ThemedText>
            </View>
          </Card>
        </Section>

        <Disclosure title="No phone with them? Sign on this phone instead">
          <View style={styles.or}>
            <ThemedText type="small" themeColor="textSecondary">
              The parent will see this signature in their app and can tap “Not me” if it wasn’t them.
            </ThemedText>
            <SignForm recordId={record.id} defaultName={guardianName ?? ''} statement={statement} />
          </View>
        </Disclosure>

        <Button title="They’ll sign later in their app" variant="secondary" onPress={() => setStep('sent')} />
          </>
        )}
      </>
    );
  }

  return (
    <>
      <Section title="How did it go?">
        <Chips options={ATTENDANCE} value={attendance} onChange={setAttendance} />
      </Section>

      {attendance === 'attended' && (
        <>
          <Section title="Level worked on">
            <Chips options={LEVELS} value={level} onChange={setLevel} />
          </Section>
          <Section title="Skills" hint={last ? 'Ticked from last time.' : undefined}>
            <Chips
              options={SKILLS}
              values={skills}
              onChange={(s) => setSkills((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]))}
            />
          </Section>
        </>
      )}

      <Section title="Notes for the family" hint="Optional">
        <TextInput
          value={notes}
          onChangeText={setNotes}
          multiline
          placeholder="Floated on her own for 5 seconds!"
          placeholderTextColor={theme.textSecondary}
          maxLength={2000}
          accessibilityLabel="Notes for the family"
          style={[styles.notes, { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.background }]}
        />
      </Section>

      <Button title={busy ? 'Saving…' : 'Save and get signature'} disabled={busy} onPress={save} />
      {error && (
        <ThemedText role="alert" type="small" style={{ color: theme.danger }}>
          {error}
        </ThemedText>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  notes: {
    borderWidth: 1,
    borderRadius: Radius.input,
    padding: Spacing.three,
    minHeight: 80,
    fontSize: 16,
    textAlignVertical: 'top',
  },
  or: { gap: Spacing.two },
  qr: { alignItems: 'center', gap: Spacing.two },
  center: { textAlign: 'center' },
  slipHint: { fontStyle: 'italic' },
});
