import { useState, type ReactNode } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import Animated from 'react-native-reanimated';

import { FOCUS_RING } from '@/components/focus-ring';
import { Icon } from '@/components/icons';
import { FadeInSoft, PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { font, Radius, Scale, Spacing } from '@/constants/theme';
import { useControlHeight } from '@/hooks/use-dense';
import { useTheme } from '@/hooks/use-theme';

/** One question on a form: its label, the control under it, then a quiet hint. Every form uses this, so they all line up. */
export function Labeled({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Label>{label}</Label>
      {children}
      {hint && (
        <ThemedText type="small" themeColor="textSecondary">
          {hint}
        </ThemedText>
      )}
    </View>
  );
}

/** The name of a question. An aside in brackets, like "(optional)", follows it in quiet text without the brackets. */
export function Label({ children }: { children: string }) {
  const [, name, aside] = /^(.*?)\s*\((.+)\)$/.exec(children) ?? [undefined, children, undefined];
  return (
    <ThemedText type="smallBold">
      {name}
      {aside && (
        <ThemedText type="small" themeColor="textSecondary">
          {'  '}
          {aside[0].toUpperCase() + aside.slice(1)}
        </ThemedText>
      )}
    </ThemedText>
  );
}

/** A box is as wide as what goes in it: two digits, a price, a phone number. Anything else gets the full line. */
function widthFor({ keyboardType, maxLength }: TextInputProps) {
  if (keyboardType === 'number-pad' && maxLength && maxLength <= 3) return 96;
  if (keyboardType === 'number-pad' || keyboardType === 'decimal-pad') return 176;
  if (keyboardType === 'phone-pad') return 240;
  return undefined;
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
        { minHeight, maxWidth: widthFor(props) },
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
      {props.secureTextEntry ? <PasswordBox {...props} accessibilityLabel={label} /> : <TextBox {...props} accessibilityLabel={label} />}
    </Labeled>
  );
}

/** A password box with an eye that shows what was typed. */
function PasswordBox(props: TextInputProps) {
  const theme = useTheme();
  const minHeight = useControlHeight();
  const [visible, setVisible] = useState(false);
  return (
    <View {...FOCUS_RING} style={[styles.password, { minHeight, borderColor: theme.inputBorder, backgroundColor: theme.background }]}>
      <TextInput
        placeholderTextColor={theme.textSecondary}
        {...props}
        secureTextEntry={!visible}
        autoCorrect={false}
        style={[styles.passwordInput, minHeight < 44 && styles.dense, { color: theme.text }]}
      />
      <PressScale
        accessibilityRole="button"
        accessibilityLabel={visible ? 'Hide password' : 'Show password'}
        onPress={() => setVisible(!visible)}
        style={[styles.eye, { height: minHeight - 2 }]}>
        <Icon name={visible ? 'eye-off' : 'eye'} size={18} color={theme.textSecondary} />
      </PressScale>
    </View>
  );
}

/** What went wrong and how to fix it, next to the field or button it's about. */
export function ErrorText({ children }: { children?: string }) {
  const theme = useTheme();
  if (!children) return null;
  return (
    <Animated.View key={children} entering={FadeInSoft} style={styles.error}>
      <View style={styles.errorIcon}>
        <Icon name="alert" size={16} color={theme.danger} />
      </View>
      <ThemedText role="alert" aria-live="assertive" type="small" themeColor="danger" style={styles.errorText}>
        {children}
      </ThemedText>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.two },
  error: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  errorIcon: { height: 20, justifyContent: 'center' },
  errorText: { flexShrink: 1 },
  password: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: Radius.input, overflow: 'hidden' },
  passwordInput: { flex: 1, minWidth: 0, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, ...Scale.body, ...font(400), outlineStyle: 'none' } as object,
  eye: { width: 48, alignItems: 'center', justifyContent: 'center' },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
  dense: { ...Scale.small },
  input: {
    width: '100%',
    borderWidth: 1,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    ...Scale.body,
    ...font(400),
  },
});
