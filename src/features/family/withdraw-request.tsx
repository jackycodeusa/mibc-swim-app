import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { cancelMyRequest } from '@/data/api';
import { useTheme } from '@/hooks/use-theme';
import { Spacing } from '@/constants/theme';

/**
 * "Withdraw request" for a family's own request that isn't paid for yet, with
 * a second tap to confirm, so a mis-tapped time doesn't stay blocked for
 * other families until a manager denies it.
 */
export function WithdrawRequest({ requestId, onDone }: { requestId: string; onDone?: () => void }) {
  const theme = useTheme();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function withdraw() {
    setBusy(true);
    setError(undefined);
    try {
      await cancelMyRequest(requestId);
      setAsking(false);
      onDone?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.box}>
      {asking ? (
        <>
          <ThemedText type="small">Withdraw this request? The time opens up for other families.</ThemedText>
          <View style={styles.row}>
            <Button title={busy ? 'Withdrawing…' : 'Yes, withdraw'} variant="danger" disabled={busy} onPress={withdraw} />
            <Button title="Keep it" variant="secondary" disabled={busy} onPress={() => setAsking(false)} />
          </View>
        </>
      ) : (
        <Button title="Withdraw request" variant="secondary" onPress={() => setAsking(true)} />
      )}
      {error && (
        <ThemedText type="small" accessibilityRole="alert" style={{ color: theme.danger }}>
          {error}
        </ThemedText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: Spacing.two },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
