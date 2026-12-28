import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { cancelSlot } from '@/data/api';
import { ErrorText } from '@/features/manager/field';
import { occurrences } from '@/features/scheduling/series';
import { useAction } from '@/hooks/use-action';

import type { CalendarEvent } from './events';

/**
 * Takes an open time nobody has asked for off the calendar, with a second tap
 * to confirm. No manager needs to approve it. A weekly time goes away on every date, so it says how many.
 */
export function CancelOpenTime({ event }: { event: CalendarEvent }) {
  const [asking, setAsking] = useState(false);
  const { busy, error, run } = useAction();
  const weekly = event.slot.bookingType === 'recurring';

  if (!asking) {
    return (
      <Button
        title={weekly ? 'Close this weekly time…' : 'Close this open time…'}
        variant="secondary"
        onPress={() => setAsking(true)}
      />
    );
  }
  return (
    <View style={styles.box}>
      <ThemedText type="small">
        {weekly
          ? `This takes all ${occurrences(event.slot).length} weeks off the calendar. To skip one week, use Weekly lessons instead.`
          : 'Families won’t be able to request it any more.'}
      </ThemedText>
      <View style={styles.row}>
        <Button
          title={busy ? 'Closing…' : weekly ? 'Yes, close every week' : 'Yes, close it'}
          variant="danger"
          disabled={!!busy}
          onPress={() => void run('cancel', () => cancelSlot(event.slot.id))}
        />
        <Button title="Keep it" variant="secondary" disabled={!!busy} onPress={() => setAsking(false)} />
      </View>
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: Spacing.two },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
