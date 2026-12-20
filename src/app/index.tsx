import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, Screen } from '@/components/basics';
import { ClubLogo } from '@/components/club-logo';
import { Toggle } from '@/components/controls';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { font, Radius, Spacing } from '@/constants/theme';
import { BACKEND, SHOW_TEST_ACCOUNTS, signIn } from '@/data/api';
import { saveLastMember, setRememberMe, useRememberedOnDevice } from '@/data/remember';
import { finishSignIn, hideSigningIn, showSigningIn } from '@/features/auth/session';
import { landingFor, takeOpenedAddress } from '@/features/navigation/landing';
import { LegalFooter } from '@/features/legal/legal-page';
import { QuoteRotator } from '@/features/quotes/quote-rotator';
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
  // The last member who signed in on this device: their ID is filled in, and
  // "Sign in as Pat" signs them in with one tap.
  const device = useRememberedOnDevice();
  const [forgot, setForgot] = useState(false);
  const saved = forgot ? undefined : device?.member;
  const [typedId, setMemberId] = useState<string>();
  const memberId = typedId ?? saved?.memberId ?? '';
  const [password, setPassword] = useState('');
  const [rememberChoice, setRemember] = useState<boolean>();
  const remember = rememberChoice ?? device?.remember ?? true;
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(id = memberId, pw = password) {
    setError(undefined);
    if (!id.trim()) {
      setError('Enter your member ID.');
      return;
    }
    setBusy(true);
    setRememberMe(remember);
    showSigningIn();
    try {
      const account = await signIn(id, pw);
      if (!account) {
        hideSigningIn();
        setError("That member ID or password didn't match. Check them and try again.");
        return;
      }
      // Open the right first screen: the page they opened before signing in (a link to a
      // lesson slip, say) if their role may see it, else setup for a brand-new account, else
      // their home. (Wait a tick so the root layout has unlocked it.)
      const to = landingFor(takeOpenedAddress(), account);
      await finishSignIn(account, () => setTimeout(() => router.replace(to as Href), 0));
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
      <ClubLogo height={44} label="Swim lessons" />

      <View style={styles.form}>
        <ThemedText role="heading" aria-level={1} themeColor="tint" style={styles.heading}>{saved ? 'Welcome back' : 'Sign in'}</ThemedText>

        {saved && (
          <View style={[styles.saved, { borderColor: theme.backgroundSelected, backgroundColor: theme.background }]}>
            <View style={[styles.initial, { backgroundColor: theme.tintSoft }]}>
              <ThemedText style={[styles.initialText, { color: theme.link }]}>{Array.from(saved.displayName)[0] ?? ''}</ThemedText>
            </View>
            <View style={{ flex: 1 }}>
              <ThemedText type="smallBold">{saved.displayName}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Member ID {saved.memberId}
              </ThemedText>
            </View>
            <PressScale
              accessibilityRole="button"
              onPress={() => {
                saveLastMember(undefined);
                setForgot(true);
                setMemberId('');
              }}>
              <ThemedText type="small" style={{ color: theme.link }}>
                Not you?
              </ThemedText>
            </PressScale>
          </View>
        )}
        {saved && (
          <Button
            title={busy ? 'Signing in…' : `Sign in as ${saved.displayName.split(' ')[0]}`}
            disabled={busy}
            onPress={() => submit(saved.memberId, password)}
          />
        )}

        <View style={[styles.field, saved && { display: 'none' }]}>
          {label('Member ID')}
          <TextInput
            style={inputStyle}
            value={memberId}
            onChangeText={setMemberId}
            placeholder="Member ID"
            placeholderTextColor={theme.textSecondary}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="username"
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
            placeholder={
              !SHOW_TEST_ACCOUNTS ? 'Password' : saved ? 'Password (blank for test accounts)' : 'Leave blank for test accounts'
            }
            placeholderTextColor={theme.textSecondary}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            returnKeyType="go"
            onSubmitEditing={() => submit()}
            accessibilityLabel="Password"
          />
        </View>

        {error && (
          <ThemedText role="alert" aria-live="assertive" type="small" style={{ color: theme.danger }}>
            {error}
          </ThemedText>
        )}
        <View style={styles.rememberRow}>
          <View style={{ flex: 1 }}>
            <ThemedText type="smallBold">Remember me</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Stay signed in on this device. Turn off on a shared computer.
            </ThemedText>
          </View>
          <Toggle value={remember} onChange={setRemember} accessibilityLabel="Remember me" />
        </View>
        {!saved && <Button title={busy ? 'Signing in…' : 'Sign in'} onPress={() => submit()} disabled={busy} />}
        <PressScale accessibilityRole="button" onPress={() => router.push('/sign-up')} style={styles.signUp}>
          <ThemedText type="small" style={styles.center}>
            New family?{' '}
            <ThemedText type="smallBold" style={{ color: theme.link }}>
              Create your account with your club membership number
            </ThemedText>
          </ThemedText>
        </PressScale>
      </View>

      {/* Test accounts: sample data, or the shared test project with EXPO_PUBLIC_SHOW_TEST_ACCOUNTS=1 only. */}
      {SHOW_TEST_ACCOUNTS && (
        <View style={[styles.divider, { borderTopColor: theme.backgroundSelected }]}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
            Or use a test account
          </ThemedText>
          <View style={styles.testGrid}>
            {TEST_IDS.map(({ id, label: name }) => (
              <View key={id} style={styles.testButton}>
                <Button
                  title={`${id}: ${name}`}
                  variant="secondary"
                  disabled={busy}
                  onPress={() => {
                    setForgot(true);
                    setMemberId(id);
                    setPassword('');
                    submit(id, '');
                  }}
                />
              </View>
            ))}
          </View>
          <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
            01 family, 02 instructor, 03 manager, 04 and 05 are a second family and instructor. 09, 10 and 11
            are brand-new accounts that go through first-time setup (a manager can reset them).{' '}
            {BACKEND === 'supabase'
              ? 'Connected to the shared test database; changes are saved for everyone.'
              : 'Using sample data; reloading resets the bookings (you stay signed in).'}
          </ThemedText>
        </View>
      )}

      <View style={styles.quote}>
        <QuoteRotator compact />
      </View>
      <LegalFooter />
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 32, lineHeight: 38, fontWeight: 800, letterSpacing: 2, textTransform: 'uppercase', textAlign: 'center' },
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
  saved: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderWidth: 1,
    borderRadius: Radius.card,
    padding: Spacing.three,
  },
  initial: { width: 40, height: 40, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  initialText: { fontSize: 18, lineHeight: 22, fontWeight: 700 },
  rememberRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  signUp: { paddingVertical: Spacing.one },
  quote: { marginTop: Spacing.four },
});
