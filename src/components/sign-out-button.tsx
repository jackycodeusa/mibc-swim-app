import { Pressable } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { signOut } from '@/features/auth/session';

/** Header button that signs out and returns to the login screen. */
export function SignOutButton() {
  return (
    <Pressable accessibilityRole="button" onPress={signOut} hitSlop={8}>
      <ThemedText style={{ color: '#208AEF' }}>Sign out</ThemedText>
    </Pressable>
  );
}
