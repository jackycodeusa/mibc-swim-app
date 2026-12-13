import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { formatLongDate, formatTimeRange } from '@/features/calendar/dates';
import { LEVEL_LABEL } from '@/features/calendar/events';
import type { LessonRecord } from '@/types/booking';

import { SignatureView } from './signature-pad';

/** What happened at one lesson, and the parent's signature if it's signed. */
export function RecordSummary({
  record,
  swimmerName,
  instructorName,
}: {
  record: LessonRecord;
  swimmerName?: string;
  instructorName?: string;
}) {
  return (
    <View style={styles.wrap}>
      <Line label="Lesson" value={`${formatLongDate(record.lessonAt)}, ${formatTimeRange(record.lessonAt, record.lengthMinutes)}`} />
      <Line label="Swimmer" value={swimmerName} />
      <Line label="Instructor" value={instructorName} />
      <Line label="Attendance" value={record.attendance === 'no-show' ? 'Did not come' : 'Attended'} />
      {record.attendance === 'attended' && <Line label="Level" value={LEVEL_LABEL[record.levelWorkedOn]} />}
      {record.skills.length > 0 && <Line label="Worked on" value={record.skills.join(', ')} />}
      <Line label="Notes" value={record.notes} />
      {record.signedAt && record.signaturePath && (
        <View style={styles.signed}>
          <SignatureView path={record.signaturePath} />
          <ThemedText type="small" themeColor="textSecondary">
            Signed by {record.signedName}{' '}
            {record.signedVia === 'in-person' ? 'at the pool' : 'in the family app'} on{' '}
            {new Date(record.signedAt).toLocaleString('en-US', {
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            })}
          </ThemedText>
        </View>
      )}
    </View>
  );
}

function Line({ label, value }: { label: string; value?: string }) {
  if (!value) return null;
  return (
    <View style={styles.line}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
        {label}
      </ThemedText>
      <ThemedText type="small" style={{ flex: 1 }}>
        {value}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.one },
  line: { flexDirection: 'row', gap: Spacing.two },
  label: { width: 90 },
  signed: { gap: Spacing.one, marginTop: Spacing.two },
});
