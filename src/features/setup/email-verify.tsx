import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { sendEmailCode, verifyEmailCode } from '@/data/api';
import { CODE_MINUTES, looksLikeEmail, normalizeEmail } from '@/features/auth/email';
import { updateSession, useSession } from '@/features/auth/session';
import { Field } from '@/features/manager/field';
import { useStatusColors, useTheme } from '@/hooks/use-theme';

/** True when this email is the one the signed-in person already verified. */
export function useEmailVerified(email: string) {
  const session = useSession();
  return !!session?.emailVerified && !!session.email && session.email === normalizeEmail(email);
}

/**
 * Email box with "Send code", then a box for the 6-digit code and "Verify".
 * Changing the email after verifying it asks for a new code.
 */
export function EmailVerify({
  label,
  email,
  onChangeEmail,
}: {
  label: string;
  email: string;
  onChangeEmail: (email: string) => void;
}) {
  const theme = useTheme();
  const badge = useStatusColors();
  const session = useSession();
  const verified = useEmailVerified(email);
  /** The email the last code went to, and the code itself when no real email was sent. */
  const [sentTo, setSentTo] = useState<{ email: string; testCode?: string; sent: boolean }>();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const waitingForCode = !verified && sentTo?.email === normalizeEmail(email);

  async function send() {
    setError(undefined);
    if (!looksLikeEmail(email)) return setError('That email doesn’t look right.');
    setBusy(true);
    try {
      const result = await sendEmailCode(email.trim());
      setSentTo({ email: normalizeEmail(email), ...result });
      setCode('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    setError(undefined);
    if (!/^\d{6}$/.test(code.trim())) return setError('Enter the 6-digit code from the email.');
    setBusy(true);
    try {
      const account = await verifyEmailCode(email.trim(), code.trim());
      if (session) updateSession({ ...session, email: account.email, emailVerified: true });
      setSentTo(undefined);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <Field
        label={label}
        value={email}
        onChangeText={onChangeEmail}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        maxLength={254}
      />
      {verified ? (
        <ThemedText type="smallBold" style={{ color: badge.confirmed.text }} accessibilityLiveRegion="polite">
          Email verified
        </ThemedText>
      ) : waitingForCode ? (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            {sentTo?.sent
              ? `We emailed a 6-digit code to ${sentTo.email}. It works for ${CODE_MINUTES} minutes. Check your spam folder if it isn’t there.`
              : `Test mode: no email was sent. Your code is ${sentTo?.testCode}.`}
          </ThemedText>
          <Field
            label="6-digit code"
            value={code}
            onChangeText={(t) => setCode(t.replace(/\D/g, ''))}
            placeholder="123456"
            keyboardType="number-pad"
            maxLength={6}
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            onSubmitEditing={verify}
          />
          <View style={styles.row}>
            <View style={styles.grow}>
              <Button title={busy ? 'Checking…' : 'Verify email'} disabled={busy} onPress={verify} />
            </View>
          </View>
          <ThemedText type="linkPrimary" style={styles.small} accessibilityRole="button" onPress={busy ? undefined : send}>
            Send a new code
          </ThemedText>
        </>
      ) : (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            {session?.emailVerified && session.email
              ? 'This is a new email, so it needs a new code.'
              : 'We’ll email you a code to make sure the address is yours.'}
          </ThemedText>
          <Button title={busy ? 'Sending…' : 'Send code'} variant="secondary" disabled={busy || !email.trim()} onPress={send} />
        </>
      )}
      {error && (
        <ThemedText type="small" style={{ color: theme.danger }} accessibilityRole="alert">
          {error}
        </ThemedText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two },
  grow: { flex: 1 },
  small: { fontSize: 14 },
});
