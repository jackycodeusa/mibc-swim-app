import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { changeMyPassword } from '@/data/api';
import { ErrorText, Field } from '@/features/manager/field';
import { useAction } from '@/hooks/use-action';

import { PASSWORD_MIN, passwordProblem } from './password-rules';

/** Settings: change my own password. Needs the current one. */
export function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const { busy, error, run, setError } = useAction();

  function close() {
    setOpen(false);
    setCurrent('');
    setNext('');
    setAgain('');
    setError(undefined);
  }

  async function save() {
    if (!current) return setError('Enter your current password.');
    const problem = passwordProblem(next, again);
    if (problem) return setError(problem);
    if (await run('save', () => changeMyPassword(current, next))) {
      close();
      setDone(true);
    }
  }

  if (!open) {
    return (
      <View style={styles.form}>
        {done && (
          <ThemedText type="small" role="status">
            Your password is changed. Other devices were signed out.
          </ThemedText>
        )}
        <View style={styles.row}>
          <Button
            title="Change password"
            variant="secondary"
            onPress={() => {
              setDone(false);
              setOpen(true);
            }}
          />
        </View>
      </View>
    );
  }
  return (
    <View style={styles.form}>
      <Field label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" autoComplete="current-password" />
      <Field
        label={`New password (at least ${PASSWORD_MIN} characters)`}
        value={next}
        onChangeText={setNext}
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
      <View style={styles.row}>
        <Button title={busy ? 'Saving…' : 'Save new password'} disabled={!!busy} onPress={save} />
        <Button title="Cancel" variant="secondary" disabled={!!busy} onPress={close} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.three },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
