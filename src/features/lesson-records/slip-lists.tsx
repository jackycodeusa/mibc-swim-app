import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, List, ListRow, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getLessonRecords, getRequests, getSlots, getSwimmers, getVouchers } from '@/data/api';
import { useData } from '@/data/use-data';
import { formatShortTime } from '@/features/calendar/dates';
import { Tag } from '@/features/vouchers/tag';
import type { LessonRecord } from '@/types/booking';

import { savedSlips, slipStatus, slipsToWrite, submittedSlips, type SlipToWrite } from './slips';

function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function openSlip(requestId: string, lessonAt: string) {
  router.push({ pathname: '/instructor/lesson-record', params: { requestId, lessonAt } });
}

/** A quiet one-line placeholder while a list loads. */
function Loading() {
  return (
    <ThemedText type="small" themeColor="textSecondary">
      Loading…
    </ThemedText>
  );
}

function useNames() {
  const { data: swimmers } = useData(() => getSwimmers());
  return (id: string) => swimmers?.find((s) => s.id === id)?.name ?? 'Swimmer';
}

/** Lessons that happened and still need a slip. Tap one to fill it out. */
export function NewSlips({ instructorId }: { instructorId: string }) {
  const { data: requests } = useData(() => getRequests({ instructorId }), [instructorId]);
  const { data: slots } = useData(() => getSlots({ instructorId }), [instructorId]);
  const { data: records } = useData(() => getLessonRecords({ instructorId }), [instructorId]);
  const [now] = useState(() => new Date());
  const name = useNames();
  const todo = requests && slots && records ? slipsToWrite(requests, slots, records, now) : undefined;

  const row = (t: SlipToWrite, i: number, label?: string) => (
    <ListRow
      key={`${t.slotId}-${t.date}`}
      first={i === 0}
      title={t.requests.map((r) => name(r.swimmerId)).join(' & ')}
      detail={`${shortDate(t.date)}, ${formatShortTime(t.date)}, ${t.requests[0].lengthMinutes} min${
        t.requests.length > 1 ? ', semi-private' : ''
      }`}
      right={
        label ? <Button title={label} onPress={() => openSlip(t.requests[0].id, t.date)} /> : <Tag label="After the lesson" tone="neutral" />
      }
    />
  );

  return (
    <View style={{ gap: Spacing.four }}>
      <Section>
        {!todo ? (
          <Loading />
        ) : (
          <List
            empty={records?.length ? 'No lessons need a slip.' : 'No lessons have happened yet.'}
            emptyHint="Slips open here once a paid lesson starts.">
            {todo.due.slice(0, 30).map((t, i) => row(t, i, 'Fill out slip'))}
          </List>
        )}
      </Section>
      {!!todo?.upcoming.length && (
        <Section title="Coming up">
          <List>{todo.upcoming.slice(0, 10).map((t, i) => row(t, i))}</List>
        </Section>
      )}
    </View>
  );
}

function SlipRow({ x, first, name, voucherApproved }: { x: LessonRecord; first: boolean; name: string; voucherApproved?: boolean }) {
  const status = voucherApproved ? { label: 'Approved', tone: 'done' as const } : slipStatus(x);
  return (
    <ListRow
      first={first}
      title={`${name}, ${shortDate(x.lessonAt)}`}
      detail={`${formatShortTime(x.lessonAt)}, ${x.lengthMinutes} min${x.attendance === 'no-show' ? ', didn’t come' : ''}${
        x.signedName ? `, signed by ${x.signedName}` : ''
      }`}
      right={<Tag label={status.label} tone={status.tone} />}>
      <Button
        title="Open"
        variant="secondary"
        accessibilityLabel={`Open slip for ${name}, ${shortDate(x.lessonAt)}`}
        onPress={() => openSlip(x.requestId, x.lessonAt)}
      />
    </ListRow>
  );
}

/** Slips filled in but not finished: one side still has to sign. */
export function SavedSlips({ instructorId }: { instructorId: string }) {
  const { data: records } = useData(() => getLessonRecords({ instructorId }), [instructorId]);
  const name = useNames();
  const saved = records ? savedSlips(records) : undefined;
  return (
    <Section hint="Not signed by both sides yet. Open one to sign it or show the parent the code.">
      {!saved ? (
        <Loading />
      ) : (
        <List empty="No saved slips." emptyHint="Every slip you filled out is signed.">
          {saved.map((x, i) => <SlipRow key={x.id} x={x} first={i === 0} name={name(x.swimmerId)} />)}
        </List>
      )}
    </Section>
  );
}

/** Slips signed by you and the parent: ready to turn in, or already turned in. */
export function SubmittedSlips({ instructorId }: { instructorId: string }) {
  const { data: records } = useData(() => getLessonRecords({ instructorId }), [instructorId]);
  const { data: vouchers } = useData(() => getVouchers({ instructorId }), [instructorId]);
  const name = useNames();
  const done = records ? submittedSlips(records) : undefined;
  const approved = new Set(vouchers?.filter((v) => v.status === 'approved').map((v) => v.id));
  return (
    <Section hint="Turn in the ready ones under Turn in for pay.">
      {!done ? (
        <Loading />
      ) : (
        <List empty="No signed slips yet." emptyHint="Slips land here once the family signs them.">
          {done.map((x, i) => (
            <SlipRow
              key={x.id}
              x={x}
              first={i === 0}
              name={name(x.swimmerId)}
              voucherApproved={!!x.voucherId && approved.has(x.voucherId)}
            />
          ))}
        </List>
      )}
    </Section>
  );
}
