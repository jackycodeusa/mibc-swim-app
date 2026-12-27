import { Link, router, type Href } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, PageHeader, Screen } from '@/components/basics';
import { TickBox } from '@/components/controls';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { BACKEND, registerFamily } from '@/data/api';
import { finishSignIn, hideSigningIn, showSigningIn } from '@/features/auth/session';
import { LegalFooter } from '@/features/legal/legal-page';
import { ErrorText, Field } from '@/features/manager/field';
import { useTheme } from '@/hooks/use-theme';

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
  const [agreed, setAgreed] = useState(false);
  const theme = useTheme();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(undefined);
    if (!memberId.trim() || !lastName.trim()) return setError('Enter your membership number and last name.');
    if (password.length < 8) return setError('Pick a password with at least 8 characters.');
    if (password !== again) return setError('The two passwords don’t match.');
    if (!agreed) return setError('Tick the box to confirm you’re a parent or guardian and agree to the Terms and Privacy Policy.');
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
        subtitle="Use the membership number on your club statement."
      />
      <Card>
        <View style={styles.form}>
          <Field
            label="Club membership number"
            value={memberId}
            onChangeText={setMemberId}
            placeholder="10452"
            autoComplete="username"
            autoCapitalize="characters"
            autoCorrect={false}
          />
          <Field label="Last name on the membership" value={lastName} onChangeText={setLastName} autoCorrect={false} autoComplete="family-name" />
          <Field
            label="Password (at least 8 characters)"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="new-password"
          />
          <Field
            label="Password again"
            value={again}
            onChangeText={setAgain}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="new-password"
            returnKeyType="go"
            onSubmitEditing={submit}
          />
          <View style={styles.consent}>
            <PressScale
              role="checkbox"
              aria-checked={agreed}
              accessibilityLabel="I’m a parent or guardian, 18 or older, and I agree to the Terms and Privacy Policy"
              onPress={() => setAgreed(!agreed)}
              style={styles.consentBox}>
              <TickBox on={agreed} />
            </PressScale>
            {/* The sentence ticks the box too (a bigger target); its links still just open the page. */}
            <ThemedText
              type="small"
              style={{ flex: 1 }}
              onPress={(e) => {
                const target = (e as unknown as { target?: { closest?: (selector: string) => unknown } }).target;
                if (!target?.closest?.('a')) setAgreed((on) => !on);
              }}>
              I’m a parent or guardian, 18 or older, and I agree to the{' '}
              <Link href={'/terms' as Href} style={{ color: theme.link, textDecorationLine: 'underline' }}>
                Terms
              </Link>{' '}
              and{' '}
              <Link href={'/privacy' as Href} style={{ color: theme.link, textDecorationLine: 'underline' }}>
                Privacy Policy
              </Link>
              .
            </ThemedText>
          </View>
          <ErrorText>{error}</ErrorText>
          <Button title={busy ? 'Checking your membership…' : 'Create account'} disabled={busy} onPress={submit} />
        </View>
      </Card>
      <ThemedText type="small" themeColor="textSecondary">
        After this, you sign in with your membership number and password.{' '}
        {BACKEND === 'sample'
          ? 'To try it with sample data: MIBC-2001 with last name Okafor (also MIBC-2002 Patel, MIBC-2003 Garcia).'
          : 'Not on the list yet? The front desk can add your membership number.'}
      </ThemedText>
      <LegalFooter />
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.three },
  consent: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.one },
  consentBox: { padding: Spacing.one },
});
