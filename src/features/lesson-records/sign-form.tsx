import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { instructorSignLessonRecord, signLessonRecord } from '@/data/api';
import { useTheme } from '@/hooks/use-theme';

import { SignaturePad } from './signature-pad';

/**
 * One side of the slip: a name (filled in) and a drawn signature.
 * - member: the parent confirms the lesson happened, on the instructor's
 *   phone at the pool or in the family app.
 * - instructor: the instructor signs their own side.
 */
export function SignForm({
  recordId,
  defaultName,
  statement,
  onSigned,
  signer = 'member',
}: {
  recordId: string;
  defaultName: string;
  statement?: string;
  onSigned?: () => void;
  signer?: 'member' | 'instructor';
}) {
  const theme = useTheme();
  // Until the signer types, follow defaultName (it can arrive after the form
  // shows, once the family's details load).
  const [typed, setName] = useState<string>();
  const name = typed ?? defaultName;
  const [path, setPath] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  // Say why the button can't be pressed yet.
  const missing =
    !path && !name.trim()
      ? 'Sign in the box and type the name to continue.'
      : !path
        ? 'Sign in the box above to continue.'
        : !name.trim()
          ? 'Type the name to continue.'
          : undefined;

  async function sign() {
    setError(undefined);
    setBusy(true);
    try {
      await (signer === 'instructor' ? instructorSignLessonRecord : signLessonRecord)(recordId, { name, path });
      onSigned?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.wrap}>
      {statement && <ThemedText type="small">{statement}</ThemedText>}
      <SignaturePad onChange={setPath} />
      <ThemedText type="small" themeColor="textSecondary">
        {signer === 'instructor' ? 'Your name' : 'Member (parent or guardian) name'}
      </ThemedText>
      <TextInput
        value={name}
        onChangeText={setName}
        maxLength={100}
        accessibilityLabel={signer === 'instructor' ? 'Your name' : "Parent or guardian's name"}
        autoComplete="name"
        style={[styles.input, { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.background }]}
      />
      <Button
        title={busy ? 'Signing…' : signer === 'instructor' ? 'Sign as instructor' : 'Sign and confirm'}
        disabled={busy || !path || !name.trim()}
        onPress={sign}
      />
      {!busy && missing && (
        <ThemedText type="small" themeColor="textSecondary">
          {missing}
        </ThemedText>
      )}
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
