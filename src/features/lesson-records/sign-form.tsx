import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { signLessonRecord } from '@/data/api';
import { useTheme } from '@/hooks/use-theme';

import { SignaturePad } from './signature-pad';

/**
 * The parent confirms the lesson happened: their name (filled in for them)
 * and a signature. Used on the instructor's phone at the pool and in the
 * family app.
 */
export function SignForm({
  recordId,
  defaultName,
  statement,
  onSigned,
}: {
  recordId: string;
  defaultName: string;
  statement: string;
  onSigned?: () => void;
}) {
  const theme = useTheme();
  const [name, setName] = useState(defaultName);
  const [path, setPath] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function sign() {
    setError(undefined);
    setBusy(true);
    try {
      await signLessonRecord(recordId, { name, path });
      onSigned?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <ThemedText type="small">{statement}</ThemedText>
      <SignaturePad onChange={setPath} />
      <ThemedText type="small" themeColor="textSecondary">
        Parent or guardian’s name
      </ThemedText>
      <TextInput
        value={name}
        onChangeText={setName}
        accessibilityLabel="Parent or guardian's name"
        autoComplete="name"
        style={[styles.input, { color: theme.text, borderColor: theme.backgroundSelected, backgroundColor: theme.background }]}
      />
      <Button title={busy ? 'Signing…' : 'Sign and confirm'} disabled={busy || !path || !name.trim()} onPress={sign} />
      {error && (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {error}
        </ThemedText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  input: {
    borderWidth: 1,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: 16,
  },
});
