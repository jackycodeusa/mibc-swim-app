import { StyleSheet } from 'react-native';

import { Icon } from '@/components/icons';
import { PressScale } from '@/components/motion';
import { BorderWidth, Radius } from '@/constants/theme';
import { useControlHeight } from '@/hooks/use-dense';
import { useTheme } from '@/hooks/use-theme';

/** A square previous / next button, for stepping through months or years. */
export function ArrowButton({
  dir,
  label,
  onPress,
  disabled,
  bare,
}: {
  dir: -1 | 1;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** No outline, for inside a sheet. */
  bare?: boolean;
}) {
  const theme = useTheme();
  const size = useControlHeight();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ hovered }) => [
        styles.arrow,
        { width: size, height: size, borderColor: bare ? 'transparent' : disabled ? theme.backgroundSelected : theme.controlBorder },
        hovered && !disabled && { backgroundColor: theme.backgroundElement },
      ]}>
      <Icon name={dir < 0 ? 'chevron-left' : 'chevron-right'} size={18} color={disabled ? theme.textTertiary : theme.text} />
    </PressScale>
  );
}

const styles = StyleSheet.create({
  arrow: { borderWidth: BorderWidth, borderRadius: Radius.button, alignItems: 'center', justifyContent: 'center' },
});
