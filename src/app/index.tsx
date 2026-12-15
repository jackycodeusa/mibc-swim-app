import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, Screen } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { font, Radius, Spacing } from '@/constants/theme';
import { BACKEND, signIn } from '@/data/api';
import { finishSignIn, hideSigningIn, showSigningIn } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';

const TEST_IDS = [
  { id: '01', label: 'Family' },
  { id: '02', label: 'Instructor' },
  { id: '03', label: 'Manager' },
  { id: '04', label: 'Family 2' },
  { id: '05', label: 'Instructor 2' },
  { id: '09', label: 'New family' },
  { id: '10', label: 'New instructor' },
  { id: '11', label: 'New manager' },
];

/**
 * Login. The member ID decides which view opens (family, instructor or
 * manager). The root layout switches views as soon as the session is set.
 */
export default function Login() {
  const theme = useTheme();
  const [memberId, setMemberId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(id = memberId, pw = password) {
    setError(undefined);
    if (!id.trim()) {
      setError('Enter your member ID.');
      return;
    }
    setBusy(true);
    showSigningIn();
    try {
      const account = await signIn(id, pw);
      if (!account) {
        hideSigningIn();
        setError("That member ID or password didn't match. Check them and try again.");
        return;
      }
      // Open the right first screen: setup for a brand-new account, otherwise their home.
      // (Wait a tick so the root layout has unlocked it.)
      await finishSignIn(account, () =>
        setTimeout(() => router.replace(account.needsSetup ? '/setup' : `/${account.role}`), 0),
      );
    } catch (e) {
      hideSigningIn();
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const inputStyle = [styles.input, { color: theme.text, borderColor: theme.backgroundSelected, backgroundColor: theme.background }];
  const label = (text: string) => (
    <ThemedText style={[styles.label, { color: theme.textSecondary }]}>{text}</ThemedText>
  );

  return (
    <Screen narrow>
      <ThemedText style={styles.wordmark}>
        MIBC <ThemedText style={[styles.wordmark, { color: theme.link }]}>SWIM</ThemedText>
      </ThemedText>

      <View style={styles.form}>
        <ThemedText style={styles.heading}>Sign in.</ThemedText>

        <View style={styles.field}>
          {label('Member ID')}
          <TextInput
            style={inputStyle}
            value={memberId}
            onChangeText={setMemberId}
            placeholder="Member ID"
            placeholderTextColor={theme.textSecondary}
            autoCapitalize="characters"
            autoCorrect={false}
            returnKeyType="go"
            onSubmitEditing={() => submit()}
            accessibilityLabel="Member ID"
          />
        </View>

        <View style={styles.field}>
          {label('Password')}
          <TextInput
            style={inputStyle}
            value={password}
            onChangeText={setPassword}
            placeholder="Leave blank for test accounts"
            placeholderTextColor={theme.textSecondary}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="go"
            onSubmitEditing={() => submit()}
            accessibilityLabel="Password"
          />
        </View>

        {error && (
          <ThemedText type="small" style={{ color: theme.danger }}>
            {error}
          </ThemedText>
        )}
        <Button title={busy ? 'Signing in…' : 'Sign in'} onPress={() => submit()} disabled={busy} />
      </View>

      <View style={[styles.divider, { borderTopColor: theme.backgroundSelected }]}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
          Or use a test account
        </ThemedText>
        <View style={styles.testGrid}>
          {TEST_IDS.map(({ id, label: name }) => (
            <View key={id} style={styles.testButton}>
              <Button
                title={`${id} · ${name}`}
                variant="secondary"
                disabled={busy}
                onPress={() => {
                  setMemberId(id);
                  setPassword('');
                  submit(id, '');
                }}
              />
            </View>
          ))}
        </View>
        <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
          01 family · 02 instructor · 03 manager · 04 and 05 are a second family and instructor. 09, 10 and 11
          are brand-new accounts that go through first-time setup (a manager can reset them).{' '}
          {BACKEND === 'supabase'
            ? 'Connected to the shared test database; changes are saved for everyone.'
            : 'Using sample data; reloading resets it.'}
        </ThemedText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wordmark: { fontSize: 15, lineHeight: 20, fontWeight: 600, letterSpacing: 1.5, textAlign: 'center' },
  heading: { fontSize: 40, lineHeight: 46, fontWeight: 600, letterSpacing: -0.8, textAlign: 'center' },
  center: { textAlign: 'center' },
  form: { gap: Spacing.three, marginTop: Spacing.four },
  field: { gap: Spacing.one + Spacing.half },
  label: { fontSize: 13, lineHeight: 18, fontWeight: 500 },
  input: {
    borderWidth: 1,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.three,
    minHeight: 50,
    fontSize: 17,
    ...font(400),
  },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.four, gap: Spacing.three },
  testGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  testButton: { flexGrow: 1, flexBasis: 140 },
});
