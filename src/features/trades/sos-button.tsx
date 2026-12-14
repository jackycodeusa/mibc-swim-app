import { useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { sosTrade } from '@/data/api';
import { ErrorText } from '@/features/manager/field';
import { useAction } from '@/hooks/use-action';
import type { ShiftTrade } from '@/types/booking';

const HOUR = 60 * 60_000;

/**
 * SOS for a posted lesson nobody has taken: one tap notifies every other
 * instructor. Can be sent again after an hour.
 */
export function SosButton({ trade }: { trade: ShiftTrade }) {
  const { busy, error, run } = useAction();
  const [sent, setSent] = useState<number>();
  const [now] = useState(() => Date.now());
  if (trade.status !== 'open') return null;
  const recent = !!trade.sosAt && now - new Date(trade.sosAt).getTime() < HOUR;
  return (
    <View style={{ gap: Spacing.one }}>
      <Button
        title={busy ? 'Sending SOS…' : recent || sent !== undefined ? 'SOS sent' : 'SOS: notify all instructors'}
        variant="danger"
        disabled={!!busy || recent || sent !== undefined}
        onPress={async () => {
          await run('sos', async () => setSent((await sosTrade(trade.id)).notified));
        }}
      />
      {(sent !== undefined || recent) && (
        <ThemedText type="small" themeColor="textSecondary">
          {sent !== undefined ? `${sent} instructors were notified.` : 'Instructors were notified in the last hour.'}
        </ThemedText>
      )}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}
