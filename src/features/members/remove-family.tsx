import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { removeFamily } from '@/data/api';
import { ErrorText } from '@/features/manager/field';

/**
 * Manager: remove a family who left the club. Two steps, so it can't happen by
 * accident. Same as the family deleting their own account: their details
 * leave the app right away, and it can be restored for 30 days from Deleted
 * accounts.
 */
export function RemoveFamily({ familyId, name }: { familyId: string; name: string }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function remove() {
    setBusy(true);
    setError(undefined);
    try {
      await removeFamily(familyId, 'REMOVE');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That didn’t work. Try again.');
      setBusy(false);
    }
  }

  if (!asking) {
    return (
      <View style={styles.row}>
        <Button
          title="Remove family…"
          variant="secondary"
          accessibilityLabel={`Remove family ${name}`}
          onPress={() => setAsking(true)}
        />
      </View>
    );
  }
  return (
    <View style={styles.ask}>
      <ThemedText type="small">
        Remove {name}? Do this when a family leaves the club. Their sign-in, contact details and swimmers’ details
        leave the app now, and lessons that haven’t happened are cancelled. You can restore it for 30 days under
        Deleted accounts; after that it’s erased.
      </ThemedText>
      <View style={styles.row}>
        <Button title="Cancel" variant="secondary" disabled={busy} onPress={() => setAsking(false)} />
        <Button title={busy ? 'Removing…' : 'Yes, remove'} variant="danger" disabled={busy} onPress={remove} />
      </View>
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({
  ask: { gap: Spacing.two, marginTop: Spacing.two, maxWidth: '100%' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.two },
});
