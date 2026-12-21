import type { ReactNode } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors, font, Radius, Spacing } from '@/constants/theme';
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

/** Labelled text box used on the forms. */
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const theme = useTheme();
  return (
    <Labeled label={label}>
      <TextInput
        {...props}
        accessibilityLabel={label}
        placeholderTextColor={theme.textSecondary}
        style={[
          styles.input,
          props.multiline && styles.multiline,
          { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.background },
          props.style,
        ]}
      />
    </Labeled>
  );
}

export function ErrorText({ children }: { children?: string }) {
  if (!children) return null;
  return (
    <ThemedText role="alert" aria-live="assertive" type="small" style={styles.error}>
      {children}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.one },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: 16, ...font(500),
  },
  error: { color: Colors.light.danger },
});
