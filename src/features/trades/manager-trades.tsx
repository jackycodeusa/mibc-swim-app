import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Button, Card, List, ListRow, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { decideTrade, getInstructors, getRequests, getSlots, getSwimmers, getTrades, withdrawTrade } from '@/data/api';
import { useData } from '@/data/use-data';
import { ErrorText, Field } from '@/features/manager/field';
import { Tag } from '@/features/vouchers/tag';
import { useAction } from '@/hooks/use-action';
import type { Instructor, Request, ShiftTrade, Slot, Swimmer } from '@/types/booking';

import { slotText, TRADE_KIND, TRADE_STATUS } from './trade-text';

/**
 * Manager: trades instructors agreed on, waiting for approval. Approving
 * moves the lesson (and for a swap, the other time back); the families'
 * bookings move with it. Denying puts it back on the board.
 */
export function ManagerTrades() {
  const { data: trades } = useData(() => getTrades());
  const { data: slots } = useData(() => getSlots());
  const { data: requests } = useData(() => getRequests());
  const { data: swimmers } = useData(() => getSwimmers());
  const { data: instructors } = useData(() => getInstructors());
  if (!trades || !slots || !instructors) return <ThemedText themeColor="textSecondary">Loading…</ThemedText>;
  const ctx = { slots, requests: requests ?? [], swimmers: swimmers ?? [], instructors };
  const waiting = trades.filter((t) => t.status === 'claimed');
  const open = trades.filter((t) => t.status === 'open');
  const done = trades.filter((t) => t.status === 'approved' || t.status === 'withdrawn').slice(0, 15);
  const name = (id?: string) => instructors.find((i) => i.id === id)?.name ?? '';

  return (
    <View style={styles.wrap}>
      <Section title={`Waiting for approval (${waiting.length})`}>
        {waiting.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            No trades to approve.
          </ThemedText>
        ) : (
          waiting.map((t, i) => (
            <Animated.View key={t.id} entering={FadeInDown.delay(i * 40).duration(220)}>
              <Decide trade={t} {...ctx} />
            </Animated.View>
          ))
        )}
      </Section>
      <Section title={`On the board (${open.length})`} hint="Posted, nobody has taken them yet.">
        <List empty="Nothing on the board.">
          {open.map((t, i) => (
            <ListRow
              key={t.id}
              first={i === 0}
              title={`${name(t.fromInstructorId)} · ${TRADE_KIND[t.kind]}`}
              detail={`${slotText(slots.find((s) => s.id === t.slotId), ctx.requests, ctx.swimmers)}${t.note ? ` · “${t.note}”` : ''}`}
              right={<TakeDown id={t.id} />}
            />
          ))}
        </List>
      </Section>
      <Section title="Recently decided">
        <List empty="Nothing yet.">
          {done.map((t, i) => (
            <ListRow
              key={t.id}
              first={i === 0}
              title={`${name(t.fromInstructorId)}${t.takenByInstructorId ? ` → ${name(t.takenByInstructorId)}` : ''}`}
              detail={slotText(slots.find((s) => s.id === t.slotId))}
              right={<Tag label={TRADE_STATUS[t.status].label} tone={TRADE_STATUS[t.status].tone} />}
            />
          ))}
        </List>
      </Section>
    </View>
  );
}

function TakeDown({ id }: { id: string }) {
  const { busy, run } = useAction();
  return <Button title={busy ? '…' : 'Take down'} variant="secondary" disabled={!!busy} onPress={() => run('x', () => withdrawTrade(id))} />;
}

function Decide({ trade, slots, requests, swimmers, instructors }: { trade: ShiftTrade; slots: Slot[]; requests: Request[]; swimmers: Swimmer[]; instructors: Instructor[] }) {
  const name = (id?: string) => instructors.find((i) => i.id === id)?.name ?? '';
  const slot = slots.find((s) => s.id === trade.slotId);
  const swap = slots.find((s) => s.id === trade.swapSlotId);
  const [denying, setDenying] = useState(false);
  const [reason, setReason] = useState('');
  const { busy, error, run } = useAction();
  return (
    <Card>
      <ThemedText type="smallBold">
        {name(trade.fromInstructorId)} → {name(trade.takenByInstructorId)}
      </ThemedText>
      <ThemedText type="small">{slotText(slot, requests, swimmers)}</ThemedText>
      {swap && (
        <ThemedText type="small" themeColor="textSecondary">
          Swap: {name(trade.takenByInstructorId)} gives back {slotText(swap, requests, swimmers)}
        </ThemedText>
      )}
      {trade.note && (
        <ThemedText type="small" themeColor="textSecondary">
          Note: “{trade.note}”
        </ThemedText>
      )}
      {denying ? (
        <>
          <Field label="Why not? (the instructor sees this)" value={reason} onChangeText={setReason} />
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
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.four },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  grow: { flexGrow: 1, flexBasis: 140 },
});
