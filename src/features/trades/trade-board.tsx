import { Fragment, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, formatWhen, Section } from '@/components/basics';
import { Box, BoxGrid, Fact, Segmented, SelectMenu } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Type } from '@/constants/theme';
import { claimTrade, postTrade, sosTrade, withdrawTrade } from '@/data/api';
import { CancelOpenTime } from '@/features/calendar/cancel-open-time';
import { pacificNow } from '@/features/calendar/dates';
import { EventCalendar } from '@/features/calendar/event-calendar';
import { buildEvents, repeatText, shortName } from '@/features/calendar/events';
import { lessonsAhead, nextStart } from '@/features/scheduling/series';
import { ErrorText, TextBox } from '@/features/manager/field';
import { LoadError } from '@/features/records/load-error';
import { Tag } from '@/features/vouchers/tag';
import { useAction } from '@/hooks/use-action';
import { useTheme } from '@/hooks/use-theme';
import type { Instructor, Request, ShiftTrade, Slot, Swimmer } from '@/types/booking';

import { SosButton } from './sos-button';
import { canTrade, cantTeachReason, slotLevels, swimmerNames, swimmersByLevel, TRADE_KIND, TRADE_STATUS, upForGrabs } from './trade-text';
import { useTrades } from './use-trades';

/**
 * The instructor trading board. On top, only the lessons other instructors
 * have and can't teach, each with a button to take it (or swap one of yours
 * for it). Below, a calendar of your own lessons: open one to trade it, drop
 * it or send an SOS, or to close a time nobody has booked.
 * A manager approves every trade before it moves.
 */
export function TradeBoard({ instructorId }: { instructorId: string }) {
  const theme = useTheme();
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
  const live = new Map(trades.filter((t) => t.status === 'open' || t.status === 'claimed').map((t) => [t.slotId, t]));
  const booked = new Set(ctx.requests.map((r) => r.slotId));
  const now = pacificNow();
  const shifts = buildEvents({ ...ctx, slots: myLessons })
    .filter((e) => e.start > now)
    .map((e) => (live.get(e.slot.id)?.status === 'open' ? { ...e, kind: 'trade' as const, mine: true } : e));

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
                <Box key={trade.id} highlight={trade.sosAt && theme.dangerFill}>
                  <TakeTrade trade={trade} slot={slot} myLessons={myLessons.filter((s) => canTrade(s, booked.has(s.id)))} me={instructors.find((i) => i.id === instructorId)} {...ctx} />
                </Box>
              ))}
            </BoxGrid>
          </>
        )}
      </Section>

      <Section title="Your lessons">
        <ThemedText type="small" themeColor="textSecondary">
          {shifts.length === 0 ? 'You have no lessons coming up.' : 'Can’t make one? Open it. Close a time nobody has booked, or trade, drop or send an SOS for a booked or weekly lesson.'}
        </ThemedText>
        <EventCalendar
          events={shifts}
          showPeople={() => true}
          ownInstructorId={instructorId}
          actions={(e) => {
            const trade = live.get(e.slot.id);
            return (
              <Fragment key={e.slot.id}>
                {trade ? (
                  <MyTrade trade={trade} instructorId={instructorId} {...ctx} />
                ) : (
                  canTrade(e.slot, e.requests.length > 0) && <GiveUpLesson slot={e.slot} />
                )}
                {/* Nobody has asked for it: close it right away, no manager needed. */}
                {e.requests.length === 0 && <CancelOpenTime event={e} />}
              </Fragment>
            );
          }}
        />
      </Section>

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
                {swappable.length
                  ? `Pick the lesson you’ll give ${shortName(from)} in return`
                  : `You have no booked or weekly lesson that ${shortName(from)} can teach in return.`}
              </ThemedText>
              {swappable.length > 0 && <SelectMenu
                title="Your lesson to swap"
                placeholder="Choose one of your lessons"
                options={swappable.map((s) => ({ value: s.id, label: formatWhen(nextStart(s)), detail: repeatText(s) }))}
                value={swapId}
                onChange={setSwapId}
              />}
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

type GiveUp = 'swap' | 'drop' | 'sos';

const GIVE_UP: Record<GiveUp, { label: string; help: string; button: string }> = {
  swap: { label: 'Trade', help: 'Another instructor takes it and gives you one of theirs.', button: 'Put it up for trade' },
  drop: { label: 'Drop', help: 'Any instructor can take it, and you get nothing back.', button: 'Drop this lesson' },
  sos: { label: 'SOS', help: 'Drops it and notifies every instructor right now that you need someone.', button: 'Send SOS to all instructors' },
};

/** For one of your own lessons: trade it, drop it, or drop it with an SOS. */
function GiveUpLesson({ slot }: { slot: Slot }) {
  const [how, setHow] = useState<GiveUp>('swap');
  const [note, setNote] = useState('');
  const { busy, error, run } = useAction();

  async function send() {
    const trade = await postTrade({ slotId: slot.id, kind: how === 'swap' ? 'swap' : 'giveaway', note });
    if (how === 'sos') await sosTrade(trade.id);
  }

  return (
    <View style={styles.action}>
      <ThemedText type="smallBold">Can’t make it?</ThemedText>
      <Segmented
        options={(['swap', 'drop', 'sos'] as const).map((value) => ({ value, label: GIVE_UP[value].label }))}
        value={how}
        onChange={setHow}
      />
      <ThemedText type="small" themeColor="textSecondary" aria-live="polite">
        {GIVE_UP[how].help} It stays yours until someone takes it and a manager approves.
        {slot.bookingType === 'recurring' ? ' Every week of it moves, not just this one.' : ''}
      </ThemedText>
      <TextBox
        value={note}
        onChangeText={setNote}
        placeholder="Note for the other instructors (optional)"
        maxLength={300}
      />
      <Button
        title={busy ? 'Sending…' : GIVE_UP[how].button}
        variant={how === 'sos' ? 'danger' : 'primary'}
        disabled={!!busy}
        onPress={() => run('send', send)}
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
});
