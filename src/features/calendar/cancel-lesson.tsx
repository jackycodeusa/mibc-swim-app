import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { CANCEL_HOURS } from '@/constants/club';
import { Spacing } from '@/constants/theme';
import { cancelBooking, cancelSlot } from '@/data/api';
import { ErrorText } from '@/features/manager/field';
import { lessonsAhead } from '@/features/scheduling/series';
import { useAction } from '@/hooks/use-action';
import type { Request, Slot } from '@/types/booking';

import { freeCancelAfter } from './cancel-rules';

/** A button that opens an explanation and a second tap to confirm. */
function AskFirst({
  title,
  explain,
  confirm,
  onConfirm,
}: {
  title: string;
  explain: string;
  confirm: string;
  onConfirm: () => Promise<unknown>;
}) {
  const [asking, setAsking] = useState(false);
  const { busy, error, run } = useAction();
  if (!asking) return <Button title={title} variant="secondary" onPress={() => setAsking(true)} />;
  return (
    <View style={styles.box}>
      <ThemedText type="small">{explain}</ThemedText>
      <View style={styles.row}>
        <Button title={busy ? 'Cancelling…' : confirm} variant="danger" disabled={!!busy} onPress={() => void run('cancel', onConfirm)} />
        <Button title="Keep it" variant="secondary" disabled={!!busy} onPress={() => setAsking(false)} />
      </View>
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const lessons = (n: number) => `${n} lesson${n === 1 ? '' : 's'}`;

/** What cancelling costs the family. Same rule as cancel_booking() in supabase/launch.sql. */
function costText(request: Request, slot: Slot): string {
  const ahead = lessonsAhead(slot);
  const late = ahead.filter((o) => o.start <= freeCancelAfter()).length;
  const free = ahead.length - late;
  if (!free) return `It starts in less than ${CANCEL_HOURS} hours, so you still pay for it.`;
  const back =
    request.paymentMethod === 'member-account'
      ? free === 1
        ? 'comes off your member account'
        : 'come off your member account'
      : request.paymentMethod === 'card' || request.paymentMethod === 'desk'
        ? `${free === 1 ? 'is' : 'are'} refunded by the club`
        : `${free === 1 ? 'isn’t' : 'aren’t'} charged`;
  if (late) {
    return `The next one starts in less than ${CANCEL_HOURS} hours, so you still pay for that one. The other ${lessons(free).replace(/^1 /, '')} ${back}.`;
  }
  return free === 1
    ? `It’s more than ${CANCEL_HOURS} hours away, so it ${back}.`
    : `They’re all more than ${CANCEL_HOURS} hours away, so they ${back}.`;
}

/** Family: cancel their own booked lesson, or the weeks still left of a weekly one. */
export function CancelMyLesson({
  request,
  slot,
  name,
  onDone,
}: {
  request: Request;
  slot: Slot;
  /** Set when two of the family's swimmers share the lesson. */
  name?: string;
  onDone?: () => void;
}) {
  const left = lessonsAhead(slot).length;
  if (!left) return null;
  const weekly = slot.bookingType === 'recurring';
  return (
    <AskFirst
      title={name ? `Cancel for ${name}…` : weekly ? 'Cancel these weekly lessons…' : 'Cancel this lesson…'}
      explain={
        weekly
          ? `This cancels the ${lessons(left)} you have left, not just one week. To miss a single week, ask your instructor to skip it. ${costText(request, slot)}`
          : costText(request, slot)
      }
      confirm={weekly ? `Yes, cancel ${lessons(left)}` : 'Yes, cancel it'}
      onConfirm={async () => {
        await cancelBooking(request.id);
        onDone?.();
      }}
    />
  );
}

/** Instructor or manager: the club cancels the lesson itself. Everyone in it is told, nobody pays, and the time goes away. */
export function CancelLessonForEveryone({ slot, onDone }: { slot: Slot; onDone?: () => void }) {
  const left = lessonsAhead(slot).length;
  if (!left) return null;
  const weekly = slot.bookingType === 'recurring';
  return (
    <AskFirst
      title={weekly ? 'Cancel these weekly lessons…' : 'Cancel this lesson…'}
      explain={
        weekly
          ? `This cancels the ${lessons(left)} left and takes the time off the calendar. The family is told and isn’t charged for them. To skip one week, the instructor uses Weekly lessons.`
          : 'The family is told and isn’t charged, and the time comes off the calendar.'
      }
      confirm={weekly ? `Yes, cancel ${lessons(left)}` : 'Yes, cancel it'}
      onConfirm={async () => {
        await cancelSlot(slot.id);
        onDone?.();
      }}
    />
  );
}

/** Manager: cancel for one family and keep the time open for others. */
export function CancelForFamily({ request, slot, name }: { request: Request; slot: Slot; name: string }) {
  const left = lessonsAhead(slot).length;
  if (!left) return null;
  return (
    <AskFirst
      title={`Cancel ${name}’s booking…`}
      explain={`${name} comes out of ${slot.bookingType === 'recurring' ? `the ${lessons(left)} left` : 'this lesson'}, the family isn’t charged for ${left === 1 ? 'it' : 'them'}, and the time opens for other families.`}
      confirm="Yes, cancel the booking"
      onConfirm={() => cancelBooking(request.id)}
    />
  );
}

const styles = StyleSheet.create({
  box: { gap: Spacing.two },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
