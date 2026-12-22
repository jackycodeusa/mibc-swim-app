import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, formatWhen, Section } from '@/components/basics';
import { DataTable } from '@/components/data-table';
import { Box, BoxGrid, Fact } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Type } from '@/constants/theme';
import { decideTrade, getInstructors, getRequests, getSlots, getSwimmers, getTrades, withdrawTrade } from '@/data/api';
import { useData } from '@/data/use-data';
import { ErrorText, Field } from '@/features/manager/field';
import { LoadError } from '@/features/records/load-error';
import { Tag } from '@/features/vouchers/tag';
import { useAction } from '@/hooks/use-action';
import { useTheme } from '@/hooks/use-theme';
import type { Instructor, Request, ShiftTrade, Slot, Swimmer } from '@/types/booking';

import { SosButton } from './sos-button';
import { cantTeachReason, slotLevels, swimmerNames, TRADE_KIND, TRADE_STATUS } from './trade-text';

/**
 * Manager: trades instructors agreed on, waiting for approval. Approving
 * moves the lesson (and for a swap, the other time back); the families'
 * bookings move with it. Denying puts it back on the board.
 */
export function ManagerTrades() {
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
  const waiting = trades.filter((t) => t.status === 'claimed');
  const open = trades.filter((t) => t.status === 'open');
  const done = trades.filter((t) => t.status === 'approved' || t.status === 'withdrawn').slice(0, 15);
  const name = (id?: string) => instructors.find((i) => i.id === id)?.name ?? '';

  return (
    <View style={styles.wrap}>
      <Section title="Waiting for approval">
        {waiting.length === 0 ? (
          <EmptyState title="No trades to approve." hint="When an instructor takes a lesson someone else put up, it waits here for you." />
        ) : (
          <BoxGrid min={300}>
            {waiting.map((t) => (
              <Box key={t.id}>
                <Decide trade={t} {...ctx} />
              </Box>
            ))}
          </BoxGrid>
        )}
      </Section>
      {open.length > 0 && (
        <Section title="On the board">
          <BoxGrid min={260}>
            {open.map((t) => {
              const slot = slots.find((s) => s.id === t.slotId);
              return (
                <Box key={t.id}>
                  <Tag label={TRADE_KIND[t.kind]} tone="waiting" />
                  <ThemedText style={Type.cardTitle}>{name(t.fromInstructorId)}</ThemedText>
                  <Fact label="Lesson" value={slot ? formatWhen(slot.start) : 'Removed'} />
                  <Fact label="Swimmer" value={swimmerNames(slot, ctx.requests, ctx.swimmers)} />
                  <Fact label="Note" value={t.note ? `“${t.note}”` : ''} />
                  <View style={{ flex: 1 }} />
                  <SosButton trade={t} />
                  <TakeDown id={t.id} />
                </Box>
              );
            })}
          </BoxGrid>
        </Section>
      )}
      {done.length > 0 && (
        <Section title="Recently decided">
          <DataTable
            label="Recently decided trades"
            rows={done}
            rowKey={(t) => t.id}
            rowName={(t) => `${name(t.fromInstructorId)}’s trade`}
            columns={[
              { title: 'From', cell: (t) => name(t.fromInstructorId) },
              { title: 'To', cell: (t) => name(t.takenByInstructorId) },
              {
                title: 'Lesson',
                flex: 1.5,
                cell: (t) => {
                  const slot = slots.find((s) => s.id === t.slotId);
                  return slot ? formatWhen(slot.start) : 'Removed';
                },
              },
              {
                title: 'Status',
                width: 130,
                corner: true,
                cell: (t) => <Tag label={TRADE_STATUS[t.status].label} tone={TRADE_STATUS[t.status].tone} />,
              },
            ]}
          />
        </Section>
      )}
    </View>
  );
}

function TakeDown({ id }: { id: string }) {
  const { busy, run } = useAction();
  return <Button title={busy ? 'Taking down…' : 'Take it down'} variant="secondary" disabled={!!busy} onPress={() => run('x', () => withdrawTrade(id))} />;
}

function Decide({ trade, slots, requests, swimmers, instructors }: { trade: ShiftTrade; slots: Slot[]; requests: Request[]; swimmers: Swimmer[]; instructors: Instructor[] }) {
  const name = (id?: string) => instructors.find((i) => i.id === id)?.name ?? '';
  const slot = slots.find((s) => s.id === trade.slotId);
  const swap = slots.find((s) => s.id === trade.swapSlotId);
  const [denying, setDenying] = useState(false);
  const [reason, setReason] = useState('');
  const { busy, error, run } = useAction();
  const theme = useTheme();
  // The server refuses a trade the taker can't teach; warn anyway in case the swimmer's level changed since.
  const taker = instructors.find((i) => i.id === trade.takenByInstructorId);
  const poster = instructors.find((i) => i.id === trade.fromInstructorId);
  const warnings = [
    cantTeachReason(taker, slotLevels(slot, requests, swimmers), false),
    swap ? cantTeachReason(poster, slotLevels(swap, requests, swimmers), false) : undefined,
  ].filter((w): w is string => !!w);
  return (
    <View style={styles.decide}>
      <Tag label={TRADE_KIND[trade.kind]} tone="waiting" />
      <Fact label="From" value={name(trade.fromInstructorId)} />
      <Fact label="To" value={name(trade.takenByInstructorId)} />
      <Fact label="Lesson" value={slot ? formatWhen(slot.start) : 'Removed'} />
      <Fact label="Swimmer" value={swimmerNames(slot, requests, swimmers)} />
      <Fact label="In return" value={swap ? formatWhen(swap.start) : ''} />
      <Fact label="Note" value={trade.note ? `“${trade.note}”` : ''} />
      {warnings.map((w) => (
        <ThemedText key={w} type="small" style={{ color: theme.danger }}>
          Check first: {w}
        </ThemedText>
      ))}
      <View style={{ flex: 1 }} />
      {denying ? (
        <>
          <Field label="Why not? (the instructor sees this)" value={reason} onChangeText={setReason} maxLength={500} />
          <View style={styles.row}>
            <View style={styles.grow}>
              <Button
                title={busy ? 'Sending…' : 'Deny trade'}
                disabled={!!busy || !reason.trim()}
                onPress={() => run('deny', () => decideTrade(trade.id, false, reason))}
              />
            </View>
            <View style={styles.grow}>
              <Button title="Back" variant="secondary" onPress={() => setDenying(false)} />
            </View>
          </View>
        </>
      ) : (
        <View style={styles.row}>
          <View style={styles.grow}>
            <Button title={busy ? 'Approving…' : 'Approve trade'} disabled={!!busy} onPress={() => run('approve', () => decideTrade(trade.id, true))} />
          </View>
          <View style={styles.grow}>
            <Button title="Deny" variant="secondary" disabled={!!busy} onPress={() => setDenying(true)} />
          </View>
        </View>
      )}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.four },
  decide: { flex: 1, gap: Spacing.two },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  grow: { flexGrow: 1, flexBasis: 140 },
});
