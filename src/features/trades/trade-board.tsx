import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';

import { Button, Card, Disclosure, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { font, Radius, Spacing } from '@/constants/theme';
import { claimTrade, getInstructors, getRequests, getSlots, getSwimmers, getTrades, postTrade, withdrawTrade } from '@/data/api';
import { useData } from '@/data/use-data';
import { shortName } from '@/features/calendar/events';
import { Chips } from '@/features/lesson-records/chips';
import { ErrorText } from '@/features/manager/field';
import { Tag } from '@/features/vouchers/tag';
import { useAction } from '@/hooks/use-action';
import { useTheme } from '@/hooks/use-theme';
import type { Instructor, Request, ShiftTrade, Slot, Swimmer } from '@/types/booking';

import { slotText, TRADE_KIND, TRADE_STATUS } from './trade-text';

/**
 * The instructor trading board, like a shift board: lessons other instructors
 * put up for trade (take one, or swap one of yours for it), your own lessons
 * to put up, and where each trade stands. A manager approves every trade
 * before the lesson moves.
 */
export function TradeBoard({ instructorId }: { instructorId: string }) {
  const { data: trades } = useData(() => getTrades());
  const { data: slots } = useData(() => getSlots());
  const { data: requests } = useData(() => getRequests());
  const { data: swimmers } = useData(() => getSwimmers());
  const { data: instructors } = useData(() => getInstructors());
  if (!trades || !slots || !instructors) return <ThemedText themeColor="textSecondary">Loading…</ThemedText>;

  const nowKey = new Date().toISOString().slice(0, 16);
  const ctx = { slots, requests: requests ?? [], swimmers: swimmers ?? [], instructors };
  const board = trades.filter((t) => t.status === 'open' && t.fromInstructorId !== instructorId);
  const mine = trades.filter((t) => t.fromInstructorId === instructorId || t.takenByInstructorId === instructorId);
  const live = new Set(trades.filter((t) => t.status === 'open' || t.status === 'claimed').map((t) => t.slotId));
  const myLessons = slots.filter(
    (s) =>
      s.instructorId === instructorId &&
      s.status !== 'cancelled' &&
      !live.has(s.id) &&
      (s.bookingType === 'recurring' ? (s.recurrence?.endDate ?? '9999') >= nowKey.slice(0, 10) : s.start >= nowKey),
  );
  const mySwappable = slots.filter((s) => s.instructorId === instructorId && s.status !== 'cancelled');

  return (
    <View style={styles.wrap}>
      <Section title={`Up for trade (${board.length})`} hint="Lessons other instructors can’t teach. Take one, and a manager approves it.">
        {board.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            Nothing on the board right now.
          </ThemedText>
        ) : (
          board.map((t, i) => (
            <Animated.View key={t.id} entering={FadeInDown.delay(i * 40).duration(220)} layout={LinearTransition}>
              <TakeCard trade={t} mySlots={mySwappable} {...ctx} />
            </Animated.View>
          ))
        )}
      </Section>

      <Section title="Put one of your lessons up" hint="Can’t make it? Post it here. It stays yours until a manager approves a trade.">
        {myLessons.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            No upcoming lessons to trade.
          </ThemedText>
        ) : (
          <PostForm slots={myLessons} requests={ctx.requests} swimmers={ctx.swimmers} />
        )}
      </Section>

      <Section title="My trades" hint="Lessons you posted or took, and where they stand.">
        {mine.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            No trades yet.
          </ThemedText>
        ) : (
          mine.map((t) => <MyTrade key={t.id} trade={t} instructorId={instructorId} {...ctx} />)
        )}
      </Section>
    </View>
  );
}

type Ctx = { slots: Slot[]; requests: Request[]; swimmers: Swimmer[]; instructors: Instructor[] };

function TakeCard({ trade, mySlots, slots, requests, swimmers, instructors }: Ctx & { trade: ShiftTrade; mySlots: Slot[] }) {
  const slot = slots.find((s) => s.id === trade.slotId);
  const from = instructors.find((i) => i.id === trade.fromInstructorId)?.name ?? 'An instructor';
  const [swapId, setSwapId] = useState<string>();
  const { busy, error, run } = useAction();
  return (
    <Card>
      <View style={styles.rowTop}>
        <ThemedText type="smallBold">{from}</ThemedText>
        <Tag label={TRADE_KIND[trade.kind]} tone="waiting" />
      </View>
      <ThemedText type="small">{slotText(slot, requests, swimmers)}</ThemedText>
      {trade.note && (
        <ThemedText type="small" themeColor="textSecondary">
          “{trade.note}”
        </ThemedText>
      )}
      {trade.kind === 'swap' && (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            Pick the time you’ll give {shortName(from)} in return:
          </ThemedText>
          <Chips
            options={mySlots.map((s) => ({ value: s.id, label: slotText(s).split(' · ').slice(0, 2).join(' · ') }))}
            value={swapId}
            onChange={setSwapId}
          />
        </>
      )}
      <Button
        title={busy ? 'Sending…' : trade.kind === 'swap' ? 'Swap and send to a manager' : 'Take it and send to a manager'}
        disabled={!!busy || (trade.kind === 'swap' && !swapId)}
        onPress={() => run('take', () => claimTrade(trade.id, swapId))}
      />
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

function PostForm({ slots, requests, swimmers }: { slots: Slot[]; requests: Request[]; swimmers: Swimmer[] }) {
  const theme = useTheme();
  const [slotId, setSlotId] = useState<string>();
  const [kind, setKind] = useState<ShiftTrade['kind']>('giveaway');
  const [note, setNote] = useState('');
  const { busy, error, run } = useAction();
  return (
    <Card>
      <ThemedText type="small" themeColor="textSecondary">
        Which lesson?
      </ThemedText>
      <Chips
        options={slots.map((s) => ({ value: s.id, label: slotText(s, requests, swimmers).split(' · ').filter((_, i) => i !== 2).join(' · ') }))}
        value={slotId}
        onChange={setSlotId}
      />
      <Chips
        options={[
          { value: 'giveaway', label: 'Anyone can take it' },
          { value: 'swap', label: 'Swap for one of theirs' },
        ]}
        value={kind}
        onChange={setKind}
      />
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="Note for the other instructors (optional), e.g. “Out of town that weekend”"
        placeholderTextColor={theme.textSecondary}
        style={[styles.input, { color: theme.text, borderColor: theme.backgroundSelected }]}
      />
      <Button
        title={busy ? 'Posting…' : 'Put it up for trade'}
        disabled={!!busy || !slotId}
        onPress={async () => {
          if (await run('post', () => postTrade({ slotId: slotId!, kind, note }))) {
            setSlotId(undefined);
            setNote('');
          }
        }}
      />
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

function MyTrade({ trade, instructorId, slots, requests, swimmers, instructors }: Ctx & { trade: ShiftTrade; instructorId: string }) {
  const slot = slots.find((s) => s.id === trade.slotId);
  const swap = slots.find((s) => s.id === trade.swapSlotId);
  const name = (id?: string) => instructors.find((i) => i.id === id)?.name ?? '';
  const posted = trade.fromInstructorId === instructorId;
  const status = TRADE_STATUS[trade.status];
  const { busy, error, run } = useAction();
  const who = posted
    ? trade.takenByInstructorId
      ? `${name(trade.takenByInstructorId)} is taking it`
      : 'Nobody has taken it yet'
    : `You’re taking it from ${name(trade.fromInstructorId)}`;
  const body = (
    <Card>
      <View style={styles.rowTop}>
        <ThemedText type="smallBold">{posted ? 'You posted' : 'You took'}</ThemedText>
        <Tag label={status.label} tone={status.tone} />
      </View>
      <ThemedText type="small">{slotText(slot, requests, swimmers)}</ThemedText>
      {swap && (
        <ThemedText type="small" themeColor="textSecondary">
          In return: {slotText(swap, requests, swimmers)}
        </ThemedText>
      )}
      <ThemedText type="small" themeColor="textSecondary">
        {who}
        {trade.denialReason && trade.status === 'open' ? ` · Last claim denied: ${trade.denialReason}` : ''}
      </ThemedText>
      {posted && (trade.status === 'open' || trade.status === 'claimed') && (
        <Button title={busy ? 'Taking down…' : 'Take it off the board'} variant="secondary" disabled={!!busy} onPress={() => run('withdraw', () => withdrawTrade(trade.id))} />
      )}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
  if (trade.status === 'withdrawn' || trade.status === 'approved') {
    return <Disclosure title={`${status.label}: ${slot ? slotText(slot).split(' · ')[0] : 'lesson'}`}>{body}</Disclosure>;
  }
  return body;
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.four },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  input: { borderWidth: 1, borderRadius: Radius.input, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, fontSize: 15, ...font(400) },
});
