import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/basics';
import { Spacing } from '@/constants/theme';
import { changeMyPassword } from '@/data/api';
import { ErrorText, Field } from '@/features/manager/field';
import { SettingsRow } from '@/features/settings/settings-list';
import { useAction } from '@/hooks/use-action';

import { PASSWORD_MIN, passwordProblem } from './password-rules';

/** Settings: the password row. Its form slides open under it, and needs the current password. */
export function PasswordRow() {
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

  return (
    <SettingsRow
      title="Password"
      detail={done ? 'Your password is changed. Other devices were signed out.' : 'Changing it signs you out on your other devices.'}
      open={open}
      action={
        !open && (
          <Button
            title="Change password"
            variant="secondary"
            onPress={() => {
              setDone(false);
              setOpen(true);
            }}
          />
        )
      }
      more={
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
      }
    />
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.four },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
