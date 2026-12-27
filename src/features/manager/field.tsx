import type { ReactNode } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { font, Radius, Scale, Spacing } from '@/constants/theme';
import { useControlHeight } from '@/hooks/use-dense';
import { useTheme } from '@/hooks/use-theme';

/** One question on a form: its label, the control under it, then a quiet hint. Every form uses this, so they all line up. */
export function Labeled({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <ThemedText type="smallBold">{label}</ThemedText>
      {children}
      {hint && (
        <ThemedText type="small" themeColor="textSecondary">
          {hint}
        </ThemedText>
      )}
    </View>
  );
}

/** The app's text box, the same height as the dropdowns and buttons beside it. */
export function TextBox(props: TextInputProps) {
  const theme = useTheme();
  const minHeight = useControlHeight();
  return (
    <TextInput
      placeholderTextColor={theme.textSecondary}
      {...props}
      style={[
        styles.input,
        { minHeight },
        minHeight < 44 && styles.dense,
        props.multiline && styles.multiline,
        { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.background },
        props.style,
      ]}
    />
  );
}

/** Labelled text box used on the forms. */
export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  return (
    <Labeled label={label} hint={hint}>
      <TextBox {...props} accessibilityLabel={label} />
    </Labeled>
  );
}

export function ErrorText({ children }: { children?: string }) {
  if (!children) return null;
  return (
    <ThemedText role="alert" aria-live="assertive" type="small" themeColor="danger">
      {children}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.one },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
  dense: { ...Scale.small },
  input: {
    borderWidth: 1,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    ...Scale.body,
    ...font(400),
  },
});
