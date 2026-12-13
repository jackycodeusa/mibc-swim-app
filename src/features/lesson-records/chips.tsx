import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const BLUE = '#208AEF';

/** A row of tappable options. One choice (`value`) or several (`values`). */
export function Chips<T extends string>({
  options,
  value,
  values,
  onChange,
  disabled,
}: {
  options: readonly { value: T; label: string }[];
  value?: T;
  values?: T[];
  onChange: (next: T) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      {options.map((o) => {
        const on = value === o.value || !!values?.includes(o.value);
        return (
          <Pressable
            key={o.value}
            accessibilityRole={values ? 'checkbox' : 'radio'}
            accessibilityState={{ checked: on, disabled }}
            disabled={disabled}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => [
              styles.chip,
              { borderColor: on ? BLUE : theme.backgroundSelected, backgroundColor: on ? `${BLUE}1F` : 'transparent' },
              pressed && { opacity: 0.6 },
            ]}>
            <ThemedText type={on ? 'smallBold' : 'small'} style={on ? { color: BLUE } : undefined}>
              {on && values ? '✓ ' : ''}
              {o.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 2,
  },
});
