import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AlertText } from '@/components/alert-text';
import { Button } from '@/components/basics';
import { TickBox } from '@/components/controls';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { instructorSignLessonRecord, signLessonRecord } from '@/data/api';
import { TextBox } from '@/features/manager/field';

import { SignaturePad, SignaturePreview } from './signature-pad';
import { typedSignature } from './typed-signature';

/**
 * One side of the slip: a name (filled in) and a signature, drawn or made from
 * the typed name for anyone who can't draw one.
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
  // Until the signer types, follow defaultName (it can arrive after the form
  // shows, once the family's details load).
  const [typed, setName] = useState<string>();
  const name = typed ?? defaultName;
  const [drawn, setDrawn] = useState('');
  const [byName, setByName] = useState(false);
  const path = byName ? typedSignature(name) : drawn;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  // Say why the button can't be pressed yet.
  const missing =
    !byName && !path && !name.trim()
      ? 'Sign in the box and type the name to continue.'
      : !byName && !path
        ? 'Sign in the box above, or tick “Sign with my typed name”.'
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
      {byName ? <SignaturePreview path={path} /> : <SignaturePad onChange={setDrawn} />}
      <PressScale
        accessibilityRole="checkbox"
        accessibilityState={{ checked: byName }}
        aria-checked={byName}
        onPress={() => {
          setByName(!byName);
          setDrawn('');
        }}
        style={styles.byName}>
        <TickBox on={byName} />
        <ThemedText type="small">Sign with my typed name instead of drawing</ThemedText>
      </PressScale>
      <ThemedText type="small" themeColor="textSecondary">
        {signer === 'instructor' ? 'Your name' : 'Member (parent or guardian) name'}
      </ThemedText>
      <TextBox
        value={name}
        onChangeText={setName}
        maxLength={100}
        accessibilityLabel={signer === 'instructor' ? 'Your name' : "Parent or guardian's name"}
        autoComplete="name"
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
        <AlertText>{error}</AlertText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  byName: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 48, alignSelf: 'flex-start' },
});
