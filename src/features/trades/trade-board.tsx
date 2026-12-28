import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, formatWhen, Section } from '@/components/basics';
import { Box, BoxGrid, Fact, Segmented, SelectMenu } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Type } from '@/constants/theme';
import { claimTrade, postTrade, withdrawTrade } from '@/data/api';
import { repeatText, shortName } from '@/features/calendar/events';
import { lessonsAhead, nextStart } from '@/features/scheduling/series';
import { ErrorText, TextBox } from '@/features/manager/field';
import { LoadError } from '@/features/records/load-error';
import { Tag } from '@/features/vouchers/tag';
import { useAction } from '@/hooks/use-action';
import type { Instructor, Request, ShiftTrade, Slot, Swimmer } from '@/types/booking';

import { SosButton } from './sos-button';
import { cantTeachReason, slotLevels, swimmerNames, swimmersByLevel, TRADE_KIND, TRADE_STATUS, upForGrabs } from './trade-text';
import { useTrades } from './use-trades';

/**
 * The instructor trading board: only the lessons other instructors have and
 * can't teach, soonest first, each with a button to take it (or swap one of
 * yours for it). Below it, put up one of your own. A manager approves every
 * trade before it moves.
 */
export function TradeBoard({ instructorId }: { instructorId: string }) {
  const { data, error: failed } = useTrades(instructorId);
  if (!data) {
    // A quiet line while loading; if a load fails, say so with a Try again button instead of waiting forever.
    return failed ? (
      <LoadError what="Trades" error={failed} />
    ) : (
      <ThemedText type="small" themeColor="textSecondary">
        Loading…
      </ThemedText>
    );
  }

  const { trades, ...ctx } = data;
  const { slots, instructors } = ctx;
  const board = upForGrabs(trades, slots, instructorId);
  const mine = trades.filter((t) => t.fromInstructorId === instructorId || t.takenByInstructorId === instructorId);
  // Lessons with no date left can't be traded (the whole lesson has already happened).
  const myLessons = slots.filter((s) => s.instructorId === instructorId && s.status !== 'cancelled' && lessonsAhead(s).length > 0);
  const live = new Set(trades.filter((t) => t.status === 'open' || t.status === 'claimed').map((t) => t.slotId));

  return (
    <View style={styles.wrap}>
      <Section title="Up for grabs">
        {board.length === 0 ? (
          <EmptyState title="Nothing up for grabs right now." hint="When another instructor can’t teach a lesson, it shows up here for you to take." />
        ) : (
          <>
            <ThemedText type="small" themeColor="textSecondary">
              Lessons other instructors can’t teach. A manager approves every trade.
            </ThemedText>
            <BoxGrid min={300} label="Lessons up for grabs">
              {board.map(({ trade, slot }) => (
                <Box key={trade.id}>
                  <TakeTrade trade={trade} slot={slot} myLessons={myLessons} me={instructors.find((i) => i.id === instructorId)} {...ctx} />
                </Box>
              ))}
            </BoxGrid>
          </>
        )}
      </Section>

      <PutUpLesson lessons={myLessons.filter((s) => !live.has(s.id))} {...ctx} />

      {mine.length > 0 && (
        <Section title="My trades">
          <BoxGrid min={260} label="My trades">
            {mine.map((t) => (
              <Box key={t.id}>
                <MyTrade trade={t} instructorId={instructorId} {...ctx} />
              </Box>
            ))}
          </BoxGrid>
        </Section>
      )}
    </View>
  );
}

type Ctx = { slots: Slot[]; requests: Request[]; swimmers: Swimmer[]; instructors: Instructor[] };

/** Pick one of your own lessons and put it on the board. */
function PutUpLesson({ lessons, requests, swimmers }: Ctx & { lessons: Slot[] }) {
  const [slotId, setSlotId] = useState<string>();
  const slot = lessons.find((s) => s.id === slotId);
  const options = lessons
    .map((s) => ({ value: s.id, start: nextStart(s), detail: `${swimmerNames(s, requests, swimmers)}. ${repeatText(s)}` }))
    .sort((a, b) => a.start.localeCompare(b.start))
    .map(({ start, ...o }) => ({ ...o, label: formatWhen(start) }));
  return (
    <Section title="Can’t make one of your lessons?">
      {lessons.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          You have no lessons coming up to put on the board.
        </ThemedText>
      ) : (
        <View style={styles.form}>
          <SelectMenu title="Your lesson" placeholder="Choose one of your lessons" options={options} value={slot?.id} onChange={setSlotId} />
          {/* A fresh form for each lesson, so a note never goes up with the wrong one. */}
          {slot && <PostTrade key={slot.id} slot={slot} />}
        </View>
      )}
    </Section>
  );
}

function TakeTrade({
  trade,
  slot,
  myLessons,
  me,
  requests,
  swimmers,
  instructors,
}: Ctx & { trade: ShiftTrade; slot: Slot; myLessons: Slot[]; me?: Instructor }) {
  const poster = instructors.find((i) => i.id === trade.fromInstructorId);
  const from = poster?.name ?? 'An instructor';
  const [swapId, setSwapId] = useState<string>();
  const { busy, error, run } = useAction();
  // Only instructors who teach the swimmer's level can take it (the server checks too).
  const levels = trade.swimmerLevels ?? slotLevels(slot, requests, swimmers);
  const cant = cantTeachReason(me, levels);
  // For a swap, offer only your lessons the poster can teach.
  const swappable = myLessons.filter((s) => !cantTeachReason(poster, slotLevels(s, requests, swimmers), false));
  return (
    <View style={styles.action}>
      <View style={styles.rowTop}>
        <ThemedText role="heading" aria-level={3} style={[Type.cardTitle, styles.when]}>
          {formatWhen(nextStart(slot))}
        </ThemedText>
        {trade.sosAt && <Tag label="SOS" tone="problem" />}
      </View>
      <Fact label="Instructor" value={from} />
      <Fact label="Length" value={`${slot.lengthMinutes} minutes`} />
      <Fact label="Repeats" value={slot.bookingType === 'recurring' ? `${repeatText(slot)}, the whole series moves` : ''} />
      <Fact label="Swimmer" value={swimmersByLevel(levels)} />
      <Fact label="Trade" value={trade.kind === 'swap' ? TRADE_KIND.swap : ''} />
      <Fact label="Their note" value={trade.note ? `“${trade.note}”` : ''} />
      {cant ? (
        <ThemedText type="small" themeColor="textSecondary">
          You can’t take this one. {cant}
        </ThemedText>
      ) : (
        <>
          {trade.kind === 'swap' && (
            <>
              <ThemedText type="small" themeColor="textSecondary">
                Pick the lesson you’ll give {shortName(from)} in return
              </ThemedText>
              <SelectMenu
                title="Your lesson to swap"
                placeholder="Choose one of your lessons"
                options={swappable.map((s) => ({ value: s.id, label: formatWhen(nextStart(s)), detail: repeatText(s) }))}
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
        </>
      )}
    </View>
  );
}

function PostTrade({ slot }: { slot: Slot }) {
  const slotId = slot.id;
  const [kind, setKind] = useState<ShiftTrade['kind']>('giveaway');
  const [note, setNote] = useState('');
  const { busy, error, run } = useAction();
  return (
    <View style={styles.action}>
      {slot.bookingType === 'recurring' && (
        <ThemedText type="small" themeColor="textSecondary">
          {repeatText(slot)}. The whole series moves to the instructor who takes it.
        </ThemedText>
      )}
      <Segmented
        options={[
          { value: 'giveaway', label: 'Anyone can take it' },
          { value: 'swap', label: 'Swap lessons' },
        ]}
        value={kind}
        onChange={setKind}
      />
      <TextBox
        value={note}
        onChangeText={setNote}
        placeholder="Note for the other instructors (optional)"
        maxLength={300}
      />
      <Button
        title={busy ? 'Posting…' : 'Put it up for trade'}
        disabled={!!busy}
        onPress={() => run('post', () => postTrade({ slotId, kind, note }))}
      />
      <ErrorText>{error}</ErrorText>
    </View>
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
  return (
    <View style={styles.action}>
      <View style={styles.rowTop}>
        <ThemedText type="smallBold">{posted ? 'You posted' : 'You took'}</ThemedText>
        <Tag label={status.label} tone={status.tone} />
      </View>
      <Fact label="Lesson" value={slot ? formatWhen(nextStart(slot)) : 'A lesson that was removed'} />
      <Fact label="Repeats" value={slot?.bookingType === 'recurring' ? `${repeatText(slot)}, the whole series moves` : ''} />
      <Fact label="Swimmer" value={!posted && trade.status === 'claimed' ? swimmersByLevel(trade.swimmerLevels) : swimmerNames(slot, requests, swimmers)} />
      <Fact label="In return" value={swap ? formatWhen(nextStart(swap)) : ''} />
      <Fact label="Status" value={who} />
      <Fact label="Last denied" value={trade.denialReason && trade.status === 'open' ? trade.denialReason : ''} />
      {posted && <SosButton trade={trade} />}
      {posted && (trade.status === 'open' || trade.status === 'claimed') && (
        <Button title={busy ? 'Taking down…' : 'Take it off the board'} variant="secondary" disabled={!!busy} onPress={() => run('withdraw', () => withdrawTrade(trade.id))} />
      )}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.four },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  action: { gap: Spacing.two },
  when: { flex: 1, minWidth: 0 },
  form: { gap: Spacing.three, maxWidth: 480 },
});
