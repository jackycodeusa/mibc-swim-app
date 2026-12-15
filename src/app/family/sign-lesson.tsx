import { router, useLocalSearchParams } from 'expo-router';

import { Button, PageHeader, Screen, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { getFamily, getInstructors, getLessonRecords, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { useSession } from '@/features/auth/session';
import { formatLongDate } from '@/features/calendar/dates';
import { LessonSlip, slipMembers, slipNotes, slipSignatures } from '@/features/lesson-records/lesson-slip';
import { SignForm } from '@/features/lesson-records/sign-form';

/**
 * The e-signature page for the parent: the same slip as on paper, filled in
 * by the instructor and already signed on their side. The parent signs the
 * Member Signature line.
 */
export default function SignLesson() {
  const { recordId } = useLocalSearchParams<{ recordId: string }>();
  const familyId = useSession()?.accountId ?? '';
  const { data: records } = useData(() => getLessonRecords({ familyId }), [familyId]);
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const { data: instructors } = useData(() => getInstructors());
  const { data: family } = useData(() => getFamily(familyId), [familyId]);

  const record = records?.find((x) => x.id === recordId);
  if (!record) {
    return (
      <Screen>
        <ThemedText>{records ? 'This lesson record was not found.' : 'Loading…'}</ThemedText>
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

  return (
    <Screen>
      <PageHeader
        title={record.signedAt ? 'Lesson slip' : 'Sign the lesson slip'}
        subtitle={
          record.signedAt
            ? 'Signed and saved. Thank you!'
            : `${instructor?.name ?? 'Your instructor'} filled this in after the lesson on ${formatLongDate(record.lessonAt)}.`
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
          <ThemedText type="small" style={{ color: '#4A5A66', fontStyle: 'italic' }}>
            The instructor hasn’t signed yet.
          </ThemedText>
        }
        memberSignHere={
          <ThemedText type="small" style={{ color: '#4A5A66', fontStyle: 'italic' }}>
            Sign below.
          </ThemedText>
        }
      />
      {record.signedAt ? (
        <Button title="Back" onPress={() => router.back()} />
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
