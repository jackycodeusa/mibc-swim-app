import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { FloatingShadow, Radius, Spacing, Tint, TintText } from '@/constants/theme';
import { signOut, useSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';

const BLUE = Tint;
const LINK = TintText;
const ROLE_LABEL = { family: 'Family', instructor: 'Instructor', manager: 'Manager' } as const;

/** Small person icon drawn with plain views, so it looks the same on iPhone and web. */
function PersonIcon() {
  return (
    <View style={styles.icon}>
      <View style={styles.head} />
      <View style={styles.body} />
    </View>
  );
}

/**
 * Person icon for the top right of every signed-in view. Tapping it opens a
 * menu with who is signed in, the family's student details, and Sign out.
 */
export function ProfileMenu() {
  const session = useSession();
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  if (!session) return null;

  function go(action: () => void) {
    setOpen(false);
    action();
  }

  return (
    <>
      <PressScale
        accessibilityRole="button"
        accessibilityLabel="Account menu"
        onPress={() => setOpen(true)}
        hitSlop={8}
        style={styles.iconButton}>
        <PersonIcon />
      </PressScale>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} accessibilityLabel="Close menu" onPress={() => setOpen(false)}>
          <Animated.View
            entering={FadeInUp.duration(180)}
            style={[styles.menu, { borderColor: theme.backgroundSelected, backgroundColor: theme.background }]}>
            <View style={styles.menuHeader}>
              <ThemedText type="smallBold">{session.displayName}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {ROLE_LABEL[session.role]}
              </ThemedText>
            </View>
            {session.role === 'family' && (
              <MenuItem label="Edit student's details" onPress={() => go(() => router.push('/family/student'))} />
            )}
            <MenuItem label="Sign out" onPress={() => go(signOut)} danger />
          </Animated.View>
        </Pressable>
      </Modal>
    </>
  );
}

function MenuItem({ label, onPress, danger }: { label: string; onPress: () => void; danger?: boolean }) {
  const theme = useTheme();
  return (
    <PressScale
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.menuItem,
        { borderTopColor: theme.backgroundSelected },
        pressed && { backgroundColor: theme.backgroundElement },
      ]}>
      <ThemedText style={{ color: danger ? '#B4483C' : LINK }}>{label}</ThemedText>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  iconButton: { marginRight: Spacing.two },
  icon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: BLUE,
    borderWidth: 1.5,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  // Head plus shoulders is 20px tall, centered in the 32px bubble.
  head: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#ffffff' },
  body: { width: 18, height: 8, borderTopLeftRadius: 9, borderTopRightRadius: 9, backgroundColor: '#ffffff' },
  backdrop: { flex: 1, backgroundColor: 'rgba(31, 42, 68, 0.25)', alignItems: 'flex-end' },
  menu: {
    marginTop: 96,
    marginRight: Spacing.three,
    width: 260,
    borderRadius: Radius.card,
    boxShadow: FloatingShadow,
    borderWidth: 1,
    overflow: 'hidden',
  },
  menuHeader: { padding: Spacing.three, gap: Spacing.half },
  menuItem: { paddingVertical: Spacing.two + Spacing.one, paddingHorizontal: Spacing.three, borderTopWidth: 1 },
});
