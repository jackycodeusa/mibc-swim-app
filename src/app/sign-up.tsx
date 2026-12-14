import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, PageHeader, Screen } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { BACKEND, registerFamily } from '@/data/api';
import { finishSignIn, hideSigningIn, showSigningIn } from '@/features/auth/session';
import { ErrorText, Field } from '@/features/manager/field';

/**
 * A new family makes their account with the membership number on their club
 * statement. It has to be on the club's member list (managers keep it in
 * Staff and settings > Club members) and the last name has to match. Then
 * they sign in with that number and fill in first-time setup.
 */
export default function SignUp() {
  const [memberId, setMemberId] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(undefined);
    if (!memberId.trim() || !lastName.trim()) return setError('Enter your membership number and last name.');
    if (password.length < 8) return setError('Pick a password with at least 8 characters.');
    if (password !== again) return setError('The two passwords don’t match.');
    setBusy(true);
    showSigningIn();
    try {
      const account = await registerFamily({ memberId, lastName, password });
      await finishSignIn(account, () => setTimeout(() => router.replace('/setup'), 0));
    } catch (e) {
      hideSigningIn();
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen narrow>
      <PageHeader
        title="Create your account"
        subtitle="Use the membership number on your club statement. Lessons you book can go on the same member account."
      />
      <Card>
        <View style={styles.form}>
          <Field
            label="Club membership number"
            value={memberId}
            onChangeText={setMemberId}
            placeholder="e.g. 10452"
            autoCapitalize="characters"
            autoCorrect={false}
          />
          <Field label="Last name on the membership" value={lastName} onChangeText={setLastName} autoCorrect={false} />
          <Field label="Password (at least 8 characters)" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
          <Field
            label="Password again"
            value={again}
            onChangeText={setAgain}
            secureTextEntry
            autoCapitalize="none"
            returnKeyType="go"
            onSubmitEditing={submit}
          />
          <ErrorText>{error}</ErrorText>
          <Button title={busy ? 'Checking your membership…' : 'Create account'} disabled={busy} onPress={submit} />
        </View>
      </Card>
      <ThemedText type="small" themeColor="textSecondary">
        After this, you sign in with your membership number and password.{' '}
        {BACKEND === 'sample'
          ? 'To try it with sample data: TEST-2001 with last name Rivera (also TEST-2002 Nguyen, TEST-2003 Okafor).'
          : 'Not on the list yet? The front desk can add your membership number.'}
      </ThemedText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.two },
});
