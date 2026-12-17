import { router, useLocalSearchParams } from 'expo-router';

import { Button, PageHeader, Screen, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { getFamily, getInstructors, getLessonRecords, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { useSession } from '@/features/auth/session';
import { formatLongDate, lessonStarted } from '@/features/calendar/dates';
import { LessonSlip, slipMembers, slipNotes, slipSignatures } from '@/features/lesson-records/lesson-slip';
import { SignForm } from '@/features/lesson-records/sign-form';
import { LoadError } from '@/features/records/load-error';

/** Back to the last screen, or the home screen when opened from a link with nothing to go back to. */
const goBack = () => (router.canGoBack() ? router.back() : router.replace('/family'));

/**
 * The e-signature page for the parent: the same slip as on paper, filled in
 * by the instructor and already signed on their side. The parent signs the
 * Member Signature line.
 */
export default function SignLesson() {
  const { recordId } = useLocalSearchParams<{ recordId: string }>();
  const familyId = useSession()?.accountId ?? '';
  const { data: records, error } = useData(() => getLessonRecords({ familyId }), [familyId]);
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const { data: instructors } = useData(() => getInstructors());
  const { data: family } = useData(() => getFamily(familyId), [familyId]);

  const record = records?.find((x) => x.id === recordId);
  if (!record) {
    return (
      <Screen>
        {!records && error ? (
          <LoadError what="This slip" error={error} />
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            {records ? 'This lesson slip was not found.' : 'Loading…'}
          </ThemedText>
        )}
        {records && <Button title="Back" variant="secondary" onPress={goBack} />}
      </Screen>
    );
  }
  const swimmer = swimmers?.find((s) => s.id === record.swimmerId);
  const instructor = instructors?.find((i) => i.id === record.instructorId);
  // Siblings in the same semi-private lesson share one slip.
  const together = (records ?? []).filter(
    (x) => x.slotId && x.slotId === record.slotId && x.lessonAt === record.lessonAt && x.id !== record.id,
  );
  const signatures = slipSignatures(record);
  const happened = lessonStarted(record.lessonAt);

  return (
    <Screen>
      <PageHeader
        title={record.signedAt ? 'Lesson slip' : 'Sign the lesson slip'}
        subtitle={
          record.signedAt
            ? 'Signed and saved.'
            : happened
              ? 'Check the slip, then sign below to confirm the lesson happened.'
              : `The lesson on ${formatLongDate(record.lessonAt)} hasn’t happened yet. You can sign after it.`
        }
      />
      <LessonSlip
        tier={instructor?.tier}
        date={record.lessonAt}
        members={slipMembers([record, ...together], [family], swimmers ?? [])}
        lessonType={record.lessonType}
        lengthMinutes={record.lengthMinutes}
        instructorName={instructor?.name}
        notes={slipNotes(record)}
        instructorSignature={signatures.instructor}
        memberSignature={signatures.member}
        instructorSignHere={
          <ThemedText type="small" themeColor="textSecondary" style={{ fontStyle: 'italic' }}>
            The instructor hasn’t signed yet.
          </ThemedText>
        }
        memberSignHere={
          <ThemedText type="small" themeColor="textSecondary" style={{ fontStyle: 'italic' }}>
            {happened ? 'Sign below.' : 'Sign after the lesson.'}
          </ThemedText>
        }
      />
      {record.signedAt || !happened ? (
        <Button title="Back" onPress={goBack} />
      ) : (
        <Section title="Member signature">
          <SignForm
            recordId={record.id}
            defaultName={family?.guardianName ?? ''}
            statement={`I confirm ${swimmer?.name ?? 'my swimmer'} had a ${record.lengthMinutes}-minute swim lesson with ${
              instructor?.name ?? 'their instructor'
            } on ${formatLongDate(record.lessonAt)}, and I understand the 48-hour cancellation policy.`}
          />
        </Section>
      )}
    </Screen>
  );
}
