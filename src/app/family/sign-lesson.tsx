import { router, useLocalSearchParams } from 'expo-router';

import { Button, Card, PageHeader, Screen, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { getFamily, getInstructors, getLessonRecords, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { useSession } from '@/features/auth/session';
import { formatLongDate } from '@/features/calendar/dates';
import { RecordSummary } from '@/features/lesson-records/record-summary';
import { SignForm } from '@/features/lesson-records/sign-form';

/** The parent reads the instructor's lesson record and signs to confirm it. */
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

  return (
    <Screen>
      <PageHeader
        title={record.signedAt ? 'Lesson record' : 'Confirm the lesson'}
        subtitle={record.signedAt ? 'Signed and saved. Thank you!' : `${instructor?.name ?? 'Your instructor'} filled this in after the lesson.`}
      />
      <Card>
        <RecordSummary record={record} swimmerName={swimmer?.name} instructorName={instructor?.name} />
      </Card>
      {record.signedAt ? (
        <Button title="Back" onPress={() => router.back()} />
      ) : (
        <Section title="Sign">
          <SignForm
            recordId={record.id}
            defaultName={family?.guardianName ?? ''}
            statement={`I confirm ${swimmer?.name ?? 'my swimmer'} had a ${record.lengthMinutes}-minute swim lesson with ${
              instructor?.name ?? 'their instructor'
            } on ${formatLongDate(record.lessonAt)}.`}
          />
        </Section>
      )}
    </Screen>
  );
}
