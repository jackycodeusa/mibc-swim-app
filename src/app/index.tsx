import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Screen, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { font, Radius, Spacing } from '@/constants/theme';
import { BACKEND, signIn } from '@/data/api';
import { setSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';

const TEST_IDS = [
  { id: '01', label: 'Family' },
  { id: '02', label: 'Instructor' },
  { id: '03', label: 'Manager' },
  { id: '04', label: 'Family 2' },
  { id: '05', label: 'Instructor 2' },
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
    try {
      const account = await signIn(id, pw);
      if (!account) {
        setError("That member ID or password didn't match. Check them and try again.");
        return;
      }
      setSession(account);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const inputStyle = [styles.input, { color: theme.text, borderColor: theme.backgroundSelected, backgroundColor: theme.background }];

  return (
    <Screen narrow>
      <View style={styles.hero}>
        <View style={styles.brand}>
          <View style={[styles.brandMark, { backgroundColor: theme.tint }]}>
            <View style={styles.wave} />
            <View style={[styles.wave, styles.waveLow]} />
          </View>
          <ThemedText style={[styles.brandName, { color: theme.tint }]}>MIBC Swim</ThemedText>
        </View>
        <ThemedText type="subtitle" style={styles.center}>
          Welcome to MIBC swim lessons
        </ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.center}>
          Sign in with your member ID to book and manage lessons.
        </ThemedText>
      </View>

      <Card>
        <View style={styles.form}>
          <View style={styles.field}>
            <ThemedText type="smallBold">Member ID</ThemedText>
            <TextInput
              style={inputStyle}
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
          </View>

          <View style={styles.field}>
            <ThemedText type="smallBold">Password</ThemedText>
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
      </Card>

      <Section
        title="Testing the app?"
        hint="Use 01 for the family view, 02 for the instructor view, or 03 for the manager view. 04 and 05 are a second family and instructor.">
        <ThemedText type="small" themeColor="textSecondary">
          {BACKEND === 'supabase'
            ? 'Connected to the shared test database. Changes are saved for everyone.'
            : 'Using in-memory sample data. Reloading the app resets it.'}
        </ThemedText>
        <View style={styles.testGrid}>
          {TEST_IDS.map(({ id, label }) => (
            <View key={id} style={styles.testButton}>
              <Button
                title={`${id} · ${label}`}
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
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: Spacing.two, paddingTop: Spacing.three },
  brand: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginBottom: Spacing.two },
  brandMark: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', gap: 4 },
  wave: { width: 20, height: 4, borderRadius: 2, backgroundColor: '#ffffff' },
  waveLow: { width: 14, opacity: 0.7 },
  brandName: { fontSize: 20, lineHeight: 26, fontWeight: 800, letterSpacing: -0.4 },
  center: { textAlign: 'center' },
  form: { gap: Spacing.three + Spacing.one },
  field: { gap: Spacing.two },
  input: {
    borderWidth: 1,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.three,
    minHeight: 48,
    fontSize: 16,
    ...font(500),
  },
  testGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  testButton: { flexGrow: 1, flexBasis: 180 },
});
