import { Platform, Pressable, StyleSheet, View } from 'react-native';

/**
 * The area around a pop-up: clicking or tapping it closes the pop-up. It is
 * for the mouse and touch only. Keyboard and screen reader users have the close
 * button or Escape, so on the web it can't take focus at all: a hidden
 * Pressable still could, and the pop-up would open with focus on nothing.
 */
export function Backdrop({ onPress }: { onPress: () => void }) {
  if (Platform.OS === 'web') return <View aria-hidden style={StyleSheet.absoluteFill} {...({ onClick: onPress } as object)} />;
  return <Pressable style={StyleSheet.absoluteFill} aria-hidden accessible={false} onPress={onPress} />;
}
