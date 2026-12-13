import { router } from 'expo-router';

import { Button, Card, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { getInstructors, getLessonRecords, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { formatLongDate } from '@/features/calendar/dates';

/** Family home: lesson records waiting for the parent's signature. Hidden when there are none. */
export function LessonsToSign({ familyId }: { familyId: string }) {
  const { data: records } = useData(() => getLessonRecords({ familyId }), [familyId]);
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const { data: instructors } = useData(() => getInstructors());
  const unsigned = records?.filter((x) => !x.signedAt) ?? [];
  if (unsigned.length === 0) return null;

  return (
    <Section title={`Lessons to sign (${unsigned.length})`} hint="Your instructor filled these in. Sign to confirm each lesson happened.">
      {unsigned.map((x) => (
        <Card key={x.id}>
          <ThemedText type="smallBold">
            {swimmers?.find((s) => s.id === x.swimmerId)?.name ?? 'Lesson'} · {formatLongDate(x.lessonAt)}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            With {instructors?.find((i) => i.id === x.instructorId)?.name ?? 'your instructor'}
            {x.skills.length ? ` · ${x.skills.slice(0, 3).join(', ')}${x.skills.length > 3 ? '…' : ''}` : ''}
          </ThemedText>
          <Button title="Review and sign" onPress={() => router.push({ pathname: '/family/sign-lesson', params: { recordId: x.id } })} />
        </Card>
      ))}
    </Section>
  );
}
