import { StyleSheet } from 'react-native';

import { Icon } from '@/components/icons';
import { PressScale } from '@/components/motion';
import { useTheme } from '@/hooks/use-theme';

/**
 * An X that closes or clears. The tap area is 44 x 44 with the icon in the
 * middle, and it reaches past its own space so the row around it keeps its size.
 */
export function CloseButton({ onPress, label = 'Close', size = 20 }: { onPress: () => void; label?: string; size?: number }) {
  const theme = useTheme();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      containerStyle={{ margin: (size - 44) / 2 }}
      style={({ hovered }) => [styles.box, hovered && { backgroundColor: theme.backgroundElement }]}>
      <Icon name="close" size={size} color={theme.textSecondary} />
    </PressScale>
  );
}

const styles = StyleSheet.create({
  box: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
