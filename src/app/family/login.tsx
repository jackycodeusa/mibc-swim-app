import { useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';

import { Button, Card, Screen, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { signInFamily } from '@/data/api';
import { setFamilySession } from '@/features/family/family-session';
import { useTheme } from '@/hooks/use-theme';

const SAMPLE_MEMBER_ID = 'TEST-1001';
const SAMPLE_EMAIL = 'pat@example.com';

/** Family signs in with their club member ID and the email on file. */
export default function FamilyLogin() {
  const theme = useTheme();
  const [memberId, setMemberId] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(id = memberId, mail = email) {
    setError(undefined);
    if (!id.trim() || !mail.trim()) {
      setError('Enter your member ID and email.');
      return;
    }
    setBusy(true);
    try {
      const family = await signInFamily({ memberId: id, email: mail });
      if (!family) {
        setError("We couldn't find a member with that ID and email. Check both and try again.");
        return;
      }
      // The layout switches to the family home as soon as the session is set.
      setFamilySession({ familyId: family.id, guardianName: family.guardianName });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const inputStyle = [styles.input, { color: theme.text, borderColor: theme.backgroundSelected }];

  return (
    <Screen>
      <ThemedText type="subtitle">Welcome to MIBC swim lessons</ThemedText>
      <ThemedText themeColor="textSecondary">
        Sign in with your club member ID and the email the club has on file.
      </ThemedText>

      <Section title="Member ID">
        <TextInput
          style={inputStyle}
          value={memberId}
          onChangeText={setMemberId}
          placeholder="TEST-1001"
          placeholderTextColor={theme.textSecondary}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="next"
          accessibilityLabel="Member ID"
        />
      </Section>

      <Section title="Email">
        <TextInput
          style={inputStyle}
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          placeholderTextColor={theme.textSecondary}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="emailAddress"
          autoComplete="email"
          returnKeyType="go"
          onSubmitEditing={() => submit()}
          accessibilityLabel="Email"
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
          Use the sample family: member ID {SAMPLE_MEMBER_ID}, email {SAMPLE_EMAIL}. Or try TEST-1002 with
          jordan@example.com.
        </ThemedText>
        <Button
          title="Use the sample family"
          variant="secondary"
          disabled={busy}
          onPress={() => {
            setMemberId(SAMPLE_MEMBER_ID);
            setEmail(SAMPLE_EMAIL);
            submit(SAMPLE_MEMBER_ID, SAMPLE_EMAIL);
          }}
        />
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
