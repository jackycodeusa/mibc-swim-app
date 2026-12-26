import { useState } from 'react';

import { Button, ButtonRow, Card, Screen, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { createManagerAccount } from '@/data/api';
import { PASSWORD_MIN } from '@/features/auth/password-rules';
import { ErrorText, Field } from '@/features/manager/field';
import { goBack } from '@/features/navigation/go';
import { NAME_MAX } from '@/features/setup/checks';
import { useAction } from '@/hooks/use-action';

/** Manager adds another manager. The app gives back a member ID to sign in with. */
export default function AddManager() {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [memberId, setMemberId] = useState<string>();
  const { busy, error, run, setError } = useAction();

  async function save() {
    if (!name.trim()) return setError('Enter the manager’s name.');
    if (password.trim().length < PASSWORD_MIN) return setError(`The password needs at least ${PASSWORD_MIN} characters.`);
    await run('save', async () => setMemberId((await createManagerAccount(name.trim(), password)).memberId));
  }

  if (memberId) {
    return (
      <Screen>
        <Card>
          <ThemedText type="smallBold">{name.trim()} can sign in now</ThemedText>
          <ThemedText>Member ID: {memberId}</ThemedText>
          <ThemedText type="small">
            Give them this member ID and the password you set. They add their own details when they first sign in, and can
            change the password in Settings.
          </ThemedText>
        </Card>
        <Button title="Done" onPress={() => goBack('/manager?section=staff')} />
      </Screen>
    );
  }
  return (
    <Screen>
      <Section title="New manager">
        <ThemedText type="small" themeColor="textSecondary">
          A manager sees every family, lesson and charge, and can add or reset other accounts. Only add people the club trusts with that.
        </ThemedText>
        <Field label="Name" value={name} onChangeText={setName} placeholder="First and last name" maxLength={NAME_MAX} autoCapitalize="words" />
        <Field
          label={`Password (at least ${PASSWORD_MIN} characters)`}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
        />
      </Section>
      <ErrorText>{error}</ErrorText>
      <ButtonRow>
        <Button title={busy ? 'Adding…' : 'Add manager'} disabled={!!busy} onPress={save} />
        <Button title="Cancel" variant="secondary" disabled={!!busy} onPress={() => goBack('/manager?section=staff')} />
      </ButtonRow>
    </Screen>
  );
}
