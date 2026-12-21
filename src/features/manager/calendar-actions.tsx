import { useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';

import { Button } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Colors, font, Radius, Spacing } from '@/constants/theme';
import { approveRequest, denyRequest } from '@/data/api';
import { useTheme } from '@/hooks/use-theme';
import { CancelOpenTime } from '@/features/calendar/cancel-open-time';
import type { CalendarEvent } from '@/features/calendar/events';

/** Approve or deny (with a reason the family sees) from a lesson's details on the calendar. */
export function ManagerCalendarActions({ event }: { event: CalendarEvent }) {
  const theme = useTheme();
  const [denying, setDenying] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const request = event.request;
  // Nobody has asked for it yet: it can come straight off the calendar.
  if (event.kind === 'open' && event.requests.length === 0) return <CancelOpenTime event={event} />;
  if (!request || request.status !== 'pending') return null;

  async function run(action: () => Promise<unknown>) {
    setError(undefined);
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!denying) {
    return (
      <>
        <Button title={busy ? 'Approving…' : 'Approve request'} disabled={busy} onPress={() => run(() => approveRequest(request.id))} />
        <Button title="Deny…" variant="secondary" disabled={busy} onPress={() => setDenying(true)} />
        {error && <ThemedText type="small" style={styles.error}>{error}</ThemedText>}
      </>
    );
  }

  return (
    <>
      <ThemedText type="smallBold">Reason for the family (required)</ThemedText>
      <TextInput
        value={reason}
        onChangeText={setReason}
        placeholder="The instructor is full that week"
        placeholderTextColor={theme.textSecondary}
        multiline
        style={[styles.input, { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.background }]}
      />
      <Button
        title={busy ? 'Denying…' : 'Deny request'}
        disabled={busy}
        onPress={() => {
          if (!reason.trim()) {
            setError('Write a reason. The family will see it.');
            return;
          }
          run(() => denyRequest(request.id, reason));
        }}
      />
      <Button title="Back" variant="secondary" disabled={busy} onPress={() => setDenying(false)} />
      {error && <ThemedText type="small" style={styles.error}>{error}</ThemedText>}
    </>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: Radius.input, padding: Spacing.two, minHeight: 64, fontSize: 16, ...font(500) },
  error: { color: Colors.light.danger },
});
