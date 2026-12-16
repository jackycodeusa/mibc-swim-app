import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, List, ListRow, Section } from '@/components/basics';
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
      <Section
        title="Create a new slip"
        hint="Paid lessons that have happened and don’t have a slip yet. Pick one to fill it out and get it signed.">
        <List
          empty={
            !todo
              ? 'Loading…'
              : records?.length
                ? 'You’re all caught up. Every lesson so far has a slip.'
                : 'No lessons have happened yet. Slips open once a lesson starts.'
          }
          emptyHint={todo ? 'After your next paid lesson it shows up here, ready to fill out.' : undefined}>
          {todo?.due.slice(0, 30).map((t, i) => row(t, i, 'Fill out slip'))}
        </List>
      </Section>
      {!!todo?.upcoming.length && (
        <Section title="Coming up" hint="Paid lessons in the next while. The slip opens here once the lesson starts.">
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
      right={
        <View style={{ gap: Spacing.one, alignItems: 'flex-end' }}>
          <Tag label={status.label} tone={status.tone} />
          <Button title="Open" variant="secondary" onPress={() => openSlip(x.requestId, x.lessonAt)} />
        </View>
      }
    />
  );
}

/** Slips filled in but not finished: one side still has to sign. */
export function SavedSlips({ instructorId }: { instructorId: string }) {
  const { data: records } = useData(() => getLessonRecords({ instructorId }), [instructorId]);
  const name = useNames();
  const saved = records ? savedSlips(records) : undefined;
  return (
    <Section title="Saved slips" hint="Filled in but not signed by both sides yet. Open one to sign it or show the parent the code.">
      <List empty={saved ? 'No saved slips. Every slip you filled out is signed.' : 'Loading…'}>
        {saved?.map((x, i) => <SlipRow key={x.id} x={x} first={i === 0} name={name(x.swimmerId)} />)}
      </List>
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
    <Section title="Submitted slips" hint="Signed by both sides. Turn in the ready ones under Turn in for pay.">
      <List empty={done ? 'No signed slips yet.' : 'Loading…'} emptyHint={done ? 'Slips land here once the family signs them.' : undefined}>
        {done?.map((x, i) => (
          <SlipRow
            key={x.id}
            x={x}
            first={i === 0}
            name={name(x.swimmerId)}
            voucherApproved={!!x.voucherId && approved.has(x.voucherId)}
          />
        ))}
      </List>
    </Section>
  );
}
