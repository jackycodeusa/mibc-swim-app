import { StyleSheet, View } from 'react-native';

import { PressScale } from '@/components/motion';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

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
          <PressScale
            key={o.value}
            accessibilityRole={values ? 'checkbox' : 'radio'}
            accessibilityState={{ checked: on, disabled }}
            disabled={disabled}
            onPress={() => onChange(o.value)}
            style={({ hovered }) => [
              styles.chip,
              {
                borderColor: on ? theme.tint : theme.backgroundSelected,
                backgroundColor: on ? theme.tintSoft : hovered ? theme.page : theme.background,
              },
            ]}>
            <ThemedText type={on ? 'smallBold' : 'small'} style={on ? { color: theme.link } : undefined}>
              {on && values ? '✓ ' : ''}
              {o.label}
            </ThemedText>
          </PressScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: {
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 2,
  },
});
