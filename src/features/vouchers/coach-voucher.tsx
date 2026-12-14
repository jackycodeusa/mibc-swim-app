import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, List, ListRow, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getLessonRecords, getSwimmers, getVouchers, turnInVoucher } from '@/data/api';
import { useData } from '@/data/use-data';
import { formatLongDate } from '@/features/calendar/dates';
import { useTheme } from '@/hooks/use-theme';
import type { LessonRecord } from '@/types/booking';

import { pacificDate } from '../../../supabase/functions/_shared/records';
import { Tag } from './tag';

/**
 * The coach's voucher: signed lessons ready to turn in for pay, lessons still
 * waiting for a signature, and past turn-ins. Replaces handing in the slips.
 */
export function CoachVoucher({ instructorId }: { instructorId: string }) {
  const theme = useTheme();
  const { data: records } = useData(() => getLessonRecords({ instructorId }), [instructorId]);
  const { data: vouchers } = useData(() => getVouchers({ instructorId }), [instructorId]);
  const { data: swimmers } = useData(() => getSwimmers());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const ready = records?.filter((x) => x.signedAt && x.instructorSignedAt && !x.disputedAt && !x.voucherId) ?? [];
  const needsMine = records?.filter((x) => !x.instructorSignedAt && !x.voucherId) ?? [];
  const unsigned = records?.filter((x) => !x.signedAt && x.instructorSignedAt) ?? [];
  const reported = records?.filter((x) => x.disputedAt && !x.voucherId) ?? [];
  const name = (x: LessonRecord) => swimmers?.find((s) => s.id === x.swimmerId)?.name ?? 'Swimmer';
  const row = (x: LessonRecord, i: number, right?: React.ReactNode) => (
    <ListRow
      key={x.id}
      first={i === 0}
      title={`${name(x)}, ${formatLongDate(x.lessonAt)}`}
      detail={x.signedName ? `Signed by ${x.signedName}${x.signedVia === 'in-person' ? ' on your phone' : ''}` : `${x.lengthMinutes} min`}
      right={right}
    />
  );

  async function turnIn() {
    setBusy(true);
    setError(undefined);
    try {
      await turnInVoucher();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: Spacing.four }}>
      <Section title={`Ready to turn in (${ready.length})`} hint="Slips signed by you and the member. Turn them in at the end of the pay period.">
        <List empty="No signed lessons waiting. Fill out a lesson record after each lesson.">{ready.map((x, i) => row(x, i))}</List>
        {ready.length > 0 && (
          <Button title={busy ? 'Turning in…' : `Turn in ${ready.length} lesson${ready.length === 1 ? '' : 's'}`} disabled={busy} onPress={turnIn} />
        )}
        {error && (
          <ThemedText type="small" style={{ color: theme.danger }}>
            {error}
          </ThemedText>
        )}
      </Section>

      {needsMine.length > 0 && (
        <Section title={`Needs your signature (${needsMine.length})`} hint="Open the lesson on your schedule and sign your side of the slip.">
          <List>
            {needsMine.map((x, i) =>
              row(
                x,
                i,
                <Button
                  title="Sign"
                  variant="secondary"
                  onPress={() => router.push({ pathname: '/instructor/lesson-record', params: { requestId: x.requestId } })}
                />,
              ),
            )}
          </List>
        </Section>
      )}

      {unsigned.length > 0 && (
        <Section title={`Waiting for a signature (${unsigned.length})`} hint="These don’t count until the parent signs.">
          <List>{unsigned.map((x, i) => row(x, i, <Tag label="Not signed" tone="waiting" />))}</List>
        </Section>
      )}

      {reported.length > 0 && (
        <Section title={`Reported by the parent (${reported.length})`} hint="The parent said the signature wasn’t them. A manager will follow up.">
          <List>{reported.map((x, i) => row(x, i, <Tag label="Reported" tone="problem" />))}</List>
        </Section>
      )}

      {!!vouchers?.length && (
        <Section title="Turned in">
          <List>
            {vouchers.map((v, i) => (
              <ListRow
                key={v.id}
                first={i === 0}
                title={`${v.recordIds.length} lesson${v.recordIds.length === 1 ? '' : 's'}`}
                detail={`Turned in ${pacificDate(v.turnedInAt)}`}
                right={v.status === 'approved' ? <Tag label="Approved" tone="done" /> : <Tag label="Turned in" tone="waiting" />}
              />
            ))}
          </List>
        </Section>
      )}
    </View>
  );
}
