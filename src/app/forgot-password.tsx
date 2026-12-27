import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, PageHeader, Screen } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { finishPasswordReset, sendPasswordReset } from '@/data/api';
import { CODE_MINUTES } from '@/features/auth/email';
import { PASSWORD_MIN, passwordProblem } from '@/features/auth/password-rules';
import { LegalFooter } from '@/features/legal/legal-page';
import { ErrorText, Field } from '@/features/manager/field';
import { useAction } from '@/hooks/use-action';

/**
 * "Forgot password?": member ID, then a code emailed to the address on the
 * account, then a new password. It never says whether a member ID exists.
 */
export default function ForgotPassword() {
  const [memberId, setMemberId] = useState('');
  const [step, setStep] = useState<'ask' | 'code' | 'done'>('ask');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const { busy, error, run, setError } = useAction();

  async function send() {
    if (!memberId.trim()) return setError('Enter your member ID.');
    if (await run('send', () => sendPasswordReset(memberId))) {
      setCode('');
      setStep('code');
    }
  }
  async function save() {
    if (!/^\d{6}$/.test(code.trim())) return setError('Enter the 6-digit code from the email.');
    const problem = passwordProblem(password, again);
    if (problem) return setError(problem);
    if (await run('save', () => finishPasswordReset(memberId, code, password))) setStep('done');
  }

  return (
    <Screen narrow>
      <PageHeader
        title={step === 'done' ? 'Password changed' : 'Reset your password'}
        subtitle={step === 'ask' ? 'We’ll email a code to the address on your account.' : undefined}
      />
      <Card>
        <View style={styles.form}>
          {step === 'ask' && (
            <>
              <Field
                label="Member ID"
                value={memberId}
                onChangeText={setMemberId}
                autoCapitalize="characters"
                autoComplete="username"
                autoCorrect={false}
                returnKeyType="go"
                onSubmitEditing={send}
              />
              <ErrorText>{error}</ErrorText>
              <Button title={busy ? 'Sending…' : 'Email me a code'} disabled={!!busy} onPress={send} />
            </>
          )}
          {step === 'code' && (
            <>
              <ThemedText type="small">
                If member ID {memberId.trim()} has a verified email, a 6-digit code is on its way. It works for {CODE_MINUTES} minutes.
              </ThemedText>
              <Field
                label="Code from the email"
                value={code}
                onChangeText={setCode}
                keyboardType="number-pad"
                maxLength={6}
                autoComplete="one-time-code"
              />
              <Field
                label={`New password (at least ${PASSWORD_MIN} characters)`}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                autoComplete="new-password"
              />
              <Field
                label="New password again"
                value={again}
                onChangeText={setAgain}
                secureTextEntry
                autoCapitalize="none"
                autoComplete="new-password"
                returnKeyType="go"
                onSubmitEditing={save}
              />
              <ErrorText>{error}</ErrorText>
              <Button title={busy === 'save' ? 'Saving…' : 'Save new password'} disabled={!!busy} onPress={save} />
              <Button
                title="Send a new code"
                variant="secondary"
                disabled={!!busy}
                onPress={() => {
                  setError(undefined);
                  setStep('ask');
                }}
              />
            </>
          )}
          {step === 'done' && (
            <>
              <ThemedText>You can sign in with your new password now. Every device was signed out.</ThemedText>
              <Button title="Go to sign in" onPress={() => router.replace('/')} />
            </>
          )}
        </View>
      </Card>
      {step !== 'done' && (
        <ThemedText type="small" themeColor="textSecondary">
          No email, or it never arrives? A manager or the front desk can reset your password for you.
        </ThemedText>
      )}
      <LegalFooter />
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.three },
});
