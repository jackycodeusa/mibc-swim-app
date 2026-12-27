import { router } from 'expo-router';

import { Button, EmptyState, Section } from '@/components/basics';
import { RecordBoxes } from '@/components/record-boxes';
import { ThemedText } from '@/components/themed-text';
import { getLessonRecords, getRequests, getSlots } from '@/data/api';
import { useSwimmerLookup } from '@/data/lookup';
import { useData } from '@/data/use-data';
import { formatLongDate, formatShortTime } from '@/features/calendar/dates';
import { isOver } from '@/features/calendar/events';
import { slipStatus, slipsToWrite } from '@/features/lesson-records/slips';
import { Tag } from '@/features/vouchers/tag';
import { useNow } from '@/hooks/use-now';
import type { LessonRecord } from '@/types/booking';

interface Taught {
  key: string;
  requestId: string;
  swimmerIds: string[];
  start: string;
  lengthMinutes: number;
  /** Unset until the slip is filled out. */
  record?: LessonRecord;
}

/** Every lesson this instructor has finished, newest first, with its slip. They leave My schedule when they end. */
export function TaughtLessons({ instructorId }: { instructorId: string }) {
  const { data: requests } = useData(() => getRequests({ instructorId }), [instructorId]);
  const { data: slots } = useData(() => getSlots({ instructorId }), [instructorId]);
  const { data: records } = useData(() => getLessonRecords({ instructorId }), [instructorId]);
  const swimmerOf = useSwimmerLookup();
  const now = useNow();

  if (!requests || !slots || !records) {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        Loading…
      </ThemedText>
    );
  }

  const lessons: Taught[] = [
    ...slipsToWrite(requests, slots, records).due.map((t) => ({
      key: `${t.slotId}@${t.date}`,
      requestId: t.requests[0].id,
      swimmerIds: t.requests.map((r) => r.swimmerId),
      start: t.date,
      lengthMinutes: t.requests[0].lengthMinutes,
    })),
    ...records.map((x) => ({
      key: x.id,
      requestId: x.requestId,
      swimmerIds: [x.swimmerId],
      start: x.lessonAt,
      lengthMinutes: x.lengthMinutes,
      record: x,
    })),
  ]
    .filter((t) => isOver(t, now))
    .sort((a, b) => b.start.localeCompare(a.start));
  const names = (t: Taught) => t.swimmerIds.map((id) => swimmerOf(id)?.name ?? 'Swimmer').join(' and ');

  return (
    <Section>
      {lessons.length === 0 ? (
        <EmptyState title="No past lessons yet." hint="A lesson moves here from your schedule when it ends." />
      ) : (
        <RecordBoxes
          label="Past lessons"
          rows={lessons}
          rowKey={(t) => t.key}
          rowName={(t) => `${names(t)}, ${formatLongDate(t.start)}`}
          fields={[
            { title: 'Swimmer', cell: names },
            { title: 'When', cell: (t) => `${formatLongDate(t.start)}\n${formatShortTime(t.start)}, ${t.lengthMinutes} minutes` },
            {
              title: 'Slip',
              foot: true,
              cell: (t) => (
                <Button
                  title={t.record ? 'Open slip' : 'Fill out slip'}
                  variant="secondary"
                  accessibilityLabel={`${t.record ? 'Open' : 'Fill out'} slip for ${names(t)}, ${formatLongDate(t.start)}`}
                  onPress={() =>
                    router.push({ pathname: '/instructor/lesson-record', params: { requestId: t.requestId, lessonAt: t.start } })
                  }
                />
              ),
            },
            {
              title: 'Status',
              corner: true,
              cell: (t) => {
                const status = t.record ? slipStatus(t.record) : { label: 'Needs a slip', tone: 'waiting' as const };
                return <Tag label={status.label} tone={status.tone} />;
              },
            },
          ]}
        />
      )}
    </Section>
  );
}
