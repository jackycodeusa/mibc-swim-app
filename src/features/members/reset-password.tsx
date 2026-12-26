import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { resetAccountPassword } from '@/data/api';
import { PASSWORD_MIN } from '@/features/auth/password-rules';
import { ErrorText, Field } from '@/features/manager/field';
import { useAction } from '@/hooks/use-action';

/**
 * Manager: give someone who forgot their password a new one, to tell them in
 * person or by phone. It's shown while typing, because the manager has to
 * read it out. They're signed out everywhere and asked to change it.
 */
export function ResetPassword({ accountId, name }: { accountId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [memberId, setMemberId] = useState<string>();
  const { busy, error, run, setError } = useAction();

  async function save() {
    if (password.trim().length < PASSWORD_MIN) return setError(`The password needs at least ${PASSWORD_MIN} characters.`);
    await run('reset', async () => setMemberId((await resetAccountPassword(accountId, password)).memberId));
  }
  function close() {
    setOpen(false);
    setPassword('');
    setMemberId(undefined);
    setError(undefined);
  }

  if (!open) {
    return (
      <View style={styles.row}>
        <Button title="Reset password…" variant="secondary" accessibilityLabel={`Reset password for ${name}`} onPress={() => setOpen(true)} />
      </View>
    );
  }
  if (memberId) {
    return (
      <View style={styles.ask}>
        <ThemedText type="small" role="status">
          Done. {name} signs in with member ID {memberId} and the password {password}. Tell them in person or by phone.
        </ThemedText>
        <View style={styles.row}>
          <Button title="Done" variant="secondary" onPress={close} />
        </View>
      </View>
    );
  }
  return (
    <View style={styles.ask}>
      <ThemedText type="small">
        Only do this when you’re sure you’re talking to {name}. They’re signed out on every device, and asked to pick their own password after.
      </ThemedText>
      <Field
        label={`Temporary password (at least ${PASSWORD_MIN} characters)`}
        value={password}
        onChangeText={setPassword}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        returnKeyType="go"
        onSubmitEditing={save}
      />
      <ErrorText>{error}</ErrorText>
      <View style={styles.row}>
        <Button title={busy ? 'Saving…' : 'Set this password'} disabled={!!busy} onPress={save} />
        <Button title="Cancel" variant="secondary" disabled={!!busy} onPress={close} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ask: { gap: Spacing.two, marginTop: Spacing.two, maxWidth: '100%' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.two },
});
