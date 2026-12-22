import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, List, ListRow, Section } from '@/components/basics';
import { Spacing } from '@/constants/theme';
import { getLessonRecords, getSwimmers, getVouchers, turnInVoucher } from '@/data/api';
import { useData } from '@/data/use-data';
import { formatLongDate } from '@/features/calendar/dates';
import { ErrorText } from '@/features/manager/field';
import type { LessonRecord } from '@/types/booking';

import { pacificDate } from '../../../supabase/functions/_shared/records';
import { Tag } from './tag';

/** "Mon, Mar 22", the same short date the slip lists use. */
const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

/**
 * The coach's voucher: signed lessons ready to turn in for pay, lessons still
 * waiting for a signature, and past turn-ins. Replaces handing in the slips.
 */
export function CoachVoucher({ instructorId }: { instructorId: string }) {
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
      title={name(x)}
      detail={`${shortDate(x.lessonAt)}, ${
        x.signedName ? `signed by ${x.signedName}${x.signedVia === 'in-person' ? ' on your phone' : ''}` : `${x.lengthMinutes} min`
      }`}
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
      <Section title="Ready to turn in" hint="Turn them in at the end of the pay period.">
        <List empty="Nothing ready to turn in." emptyHint="Fill out a slip after each lesson.">{ready.map((x, i) => row(x, i))}</List>
        {ready.length > 0 && (
          <Button title={busy ? 'Turning in…' : `Turn in ${ready.length} lesson${ready.length === 1 ? '' : 's'}`} disabled={busy} onPress={turnIn} />
        )}
        <ErrorText>{error}</ErrorText>
      </Section>

      {needsMine.length > 0 && (
        <Section title="Needs your signature">
          <List>
            {needsMine.map((x, i) =>
              row(
                x,
                i,
                <Button
                  title="Sign"
                  variant="secondary"
                  accessibilityLabel={`Sign slip for ${name(x)}, ${formatLongDate(x.lessonAt)}`}
                  onPress={() => router.push({ pathname: '/instructor/lesson-record', params: { requestId: x.requestId, lessonAt: x.lessonAt } })}
                />,
              ),
            )}
          </List>
        </Section>
      )}

      {unsigned.length > 0 && (
        <Section title="Waiting for a signature" hint="These don’t count until the parent signs.">
          <List>{unsigned.map((x, i) => row(x, i, <Tag label="Not signed" tone="waiting" />))}</List>
        </Section>
      )}

      {reported.length > 0 && (
        <Section title="Reported by the parent" hint="The parent said the signature wasn’t them. A manager will follow up.">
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
