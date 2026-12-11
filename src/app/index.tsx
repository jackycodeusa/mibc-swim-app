import { useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';

import { Button, Card, Screen, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { signIn } from '@/data/api';
import { setSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';

const TEST_IDS = [
  { id: '01', label: 'Family' },
  { id: '02', label: 'Instructor' },
  { id: '03', label: 'Manager' },
];

/**
 * Login. The member ID decides which view opens (family, instructor or
 * manager). The root layout switches views as soon as the session is set.
 */
export default function Login() {
  const theme = useTheme();
  const [memberId, setMemberId] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(id = memberId) {
    setError(undefined);
    if (!id.trim()) {
      setError('Enter your member ID.');
      return;
    }
    setBusy(true);
    try {
      const account = await signIn(id);
      if (!account) {
        setError("We couldn't find that member ID. Check it and try again.");
        return;
      }
      setSession(account);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <ThemedText type="subtitle">Welcome to MIBC swim lessons</ThemedText>
      <ThemedText themeColor="textSecondary">Sign in with your member ID.</ThemedText>

      <Section title="Member ID">
        <TextInput
          style={[styles.input, { color: theme.text, borderColor: theme.backgroundSelected }]}
          value={memberId}
          onChangeText={setMemberId}
          placeholder="01"
          placeholderTextColor={theme.textSecondary}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="go"
          onSubmitEditing={() => submit()}
          accessibilityLabel="Member ID"
        />
      </Section>

      {error && (
        <ThemedText type="small" style={styles.error}>
          {error}
        </ThemedText>
      )}
      <Button title={busy ? 'Signing in…' : 'Sign in'} onPress={() => submit()} disabled={busy} />

      <Card>
        <ThemedText type="smallBold">Testing the app?</ThemedText>
        <ThemedText type="small">
          Use 01 for the family view, 02 for the instructor view, or 03 for the manager view.
        </ThemedText>
        {TEST_IDS.map(({ id, label }) => (
          <Button
            key={id}
            title={`${id} · ${label}`}
            variant="secondary"
            disabled={busy}
            onPress={() => {
              setMemberId(id);
              submit(id);
            }}
          />
        ))}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.one,
    fontSize: 16,
  },
  error: { color: '#D93025' },
});
