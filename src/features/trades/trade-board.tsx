import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, EmptyState, formatWhen, Section } from '@/components/basics';
import { Box, BoxGrid, Fact, Segmented, SelectMenu } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, CardShadow, font, Radius, Spacing } from '@/constants/theme';
import { claimTrade, getInstructors, getRequests, getSlots, getSwimmers, getTrades, postTrade, withdrawTrade } from '@/data/api';
import { useData } from '@/data/use-data';
import { EventCalendar } from '@/features/calendar/event-calendar';
import { buildEvents, repeatText, shortName } from '@/features/calendar/events';
import { lessonsAhead } from '@/features/scheduling/series';
import { ErrorText } from '@/features/manager/field';
import { LoadError } from '@/features/records/load-error';
import { Tag } from '@/features/vouchers/tag';
import { useAction } from '@/hooks/use-action';
import { useTheme } from '@/hooks/use-theme';
import type { Instructor, Request, ShiftTrade, Slot, Swimmer } from '@/types/booking';

import { SosButton } from './sos-button';
import { cantTeachReason, slotLevels, swimmerNames, TRADE_KIND, TRADE_STATUS } from './trade-text';

/**
 * The instructor trading board, like a shift board, on the calendar: lessons
 * other instructors put up show in their own "up for grabs" color. Open one
 * for the details and take it (or swap one of yours for it); open one of your
 * own lessons to put it up. A manager approves every trade before it moves.
 */
export function TradeBoard({ instructorId }: { instructorId: string }) {
  const theme = useTheme();
  const { data: trades, error: tradesError } = useData(() => getTrades());
  const { data: slots, error: slotsError } = useData(() => getSlots());
  const { data: requests } = useData(() => getRequests());
  const { data: swimmers } = useData(() => getSwimmers());
  const { data: instructors, error: instructorsError } = useData(() => getInstructors());
  if (!trades || !slots || !instructors) {
    // A quiet line while loading; if a load fails, say so with a Try again button instead of waiting forever.
    const failed = tradesError ?? slotsError ?? instructorsError;
    return failed ? (
      <LoadError what="Trades" error={failed} />
    ) : (
      <ThemedText type="small" themeColor="textSecondary">
        Loading…
      </ThemedText>
    );
  }

  const ctx = { slots, requests: requests ?? [], swimmers: swimmers ?? [], instructors };
  const liveTrades = trades.filter((t) => t.status === 'open' || t.status === 'claimed');
  const tradeFor = (slotId: string) => liveTrades.find((t) => t.slotId === slotId);
  const board = trades.filter((t) => t.status === 'open' && t.fromInstructorId !== instructorId);
  const mine = trades.filter((t) => t.fromInstructorId === instructorId || t.takenByInstructorId === instructorId);
  // Lessons with no date left can't be traded (the whole lesson has already happened).
  const mySwappable = slots.filter((s) => s.instructorId === instructorId && s.status !== 'cancelled' && lessonsAhead(s).length > 0);

  // The calendar: your own lessons, plus every lesson up for grabs in its own color.
  const events = buildEvents({ ...ctx })
    .filter((e) => e.kind !== 'cancelled')
    .filter((e) => e.slot.instructorId === instructorId || board.some((t) => t.slotId === e.slot.id))
    .map((e) => {
      const t = tradeFor(e.slot.id);
      return t?.status === 'open'
        ? {
            ...e,
            kind: 'trade' as const,
            label: `${t.sosAt ? 'SOS ' : ''}${shortName(e.instructor?.name ?? '')}`,
            // Your own posted lesson gets its own help line, not the taker's.
            mine: t.fromInstructorId === instructorId,
          }
        : e;
    });

  return (
    <View style={styles.wrap}>
      <View style={[styles.summary, { borderColor: theme.backgroundSelected, backgroundColor: theme.background, boxShadow: CardShadow }]}>
        <ThemedText type="smallBold" style={styles.summaryTitle}>
          {board.length === 0 ? 'Nothing up for grabs right now' : `${board.length} lesson${board.length === 1 ? '' : 's'} up for grabs`}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {board.length === 0
            ? 'Open one of your lessons on the calendar to put it up. A manager approves every trade.'
            : 'Open one on the calendar to take it. A manager approves every trade.'}
        </ThemedText>
      </View>
      <EventCalendar
        events={events}
        kinds={(['trade', 'open', 'pending', 'approved', 'booked'] as const).filter(
          (k) => k === 'trade' || k === 'open' || k === 'booked' || events.some((e) => e.kind === k),
        )}
        showPeople={() => true}
        ownInstructorId={instructorId}
        actions={(e) => {
          const trade = tradeFor(e.slot.id);
          if (trade && trade.fromInstructorId !== instructorId && trade.status === 'open') {
            return <TakeTrade trade={trade} mySlots={mySwappable} me={instructors.find((i) => i.id === instructorId)} {...ctx} />;
          }
          if (e.slot.instructorId === instructorId) {
            if (trade) return <MyTrade trade={trade} instructorId={instructorId} {...ctx} />;
            if (!lessonsAhead(e.slot).length) return null;
            return <PostTrade slot={e.slot} />;
          }
          return null;
        }}
      />

      <Section title="My trades">
        {mine.length === 0 ? (
          <EmptyState title="No trades yet." />
        ) : (
          <BoxGrid min={260}>
            {mine.map((t) => (
              <Box key={t.id}>
                <MyTrade trade={t} instructorId={instructorId} {...ctx} />
              </Box>
            ))}
          </BoxGrid>
        )}
      </Section>
    </View>
  );
}

type Ctx = { slots: Slot[]; requests: Request[]; swimmers: Swimmer[]; instructors: Instructor[] };

function TakeTrade({ trade, mySlots, me, slots, requests, swimmers, instructors }: Ctx & { trade: ShiftTrade; mySlots: Slot[]; me?: Instructor }) {
  const poster = instructors.find((i) => i.id === trade.fromInstructorId);
  const from = poster?.name ?? 'An instructor';
  const [swapId, setSwapId] = useState<string>();
  const { busy, error, run } = useAction();
  // Only instructors who teach the swimmer's level can take it (the server checks too).
  const levels = trade.swimmerLevels ?? slotLevels(slots.find((s) => s.id === trade.slotId), requests, swimmers);
  const cant = cantTeachReason(me, levels);
  // For a swap, offer only your lessons the poster can teach.
  const swappable = mySlots.filter((s) => !cantTeachReason(poster, slotLevels(s, requests, swimmers), false));
  if (cant) {
    return (
      <View style={styles.action}>
        <Fact label="Posted by" value={from} />
        <ThemedText type="small" themeColor="textSecondary">
          You can’t take this one. {cant}
        </ThemedText>
      </View>
    );
  }
  return (
    <View style={styles.action}>
      <Fact label="Posted by" value={from} />
      <Fact label="Trade" value={TRADE_KIND[trade.kind]} />
      <Fact label="Their note" value={trade.note ? `“${trade.note}”` : ''} />
      {trade.sosAt && <Fact label="Urgent" value="SOS sent: they need someone soon" />}
      {trade.kind === 'swap' && (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            Pick the lesson you’ll give {shortName(from)} in return
          </ThemedText>
          <SelectMenu
            title="Your lesson to swap"
            placeholder="Choose one of your lessons"
            options={swappable.map((s) => ({ value: s.id, label: formatWhen(s.start), detail: repeatText(s) }))}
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
    </View>
  );
}

function PostTrade({ slot }: { slot: Slot }) {
  const slotId = slot.id;
  const theme = useTheme();
  const [kind, setKind] = useState<ShiftTrade['kind']>('giveaway');
  const [note, setNote] = useState('');
  const { busy, error, run } = useAction();
  return (
    <View style={styles.action}>
      <ThemedText type="smallBold">Can’t make it? Put it up for trade</ThemedText>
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
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="Note for the other instructors (optional)"
        placeholderTextColor={theme.textSecondary}
        maxLength={300}
        style={[styles.input, { color: theme.text, borderColor: theme.inputBorder }]}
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
      <Fact label="Lesson" value={slot ? formatWhen(slot.start) : 'A lesson that was removed'} />
      <Fact label="Repeats" value={slot?.bookingType === 'recurring' ? `${repeatText(slot)}, the whole series moves` : ''} />
      <Fact label="Swimmer" value={swimmerNames(slot, requests, swimmers)} />
      <Fact label="In return" value={swap ? formatWhen(swap.start) : ''} />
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
  summary: {
    gap: Spacing.half,
    borderWidth: BorderWidth,
    borderRadius: Radius.card,
    padding: Spacing.three,
  },
  summaryTitle: { fontSize: 18, lineHeight: 24 },
  input: { borderWidth: 1, borderRadius: Radius.input, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, fontSize: 15, ...font(400) },
});
