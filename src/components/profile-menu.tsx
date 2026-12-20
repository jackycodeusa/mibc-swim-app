import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Keyframe } from 'react-native-reanimated';

import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { FloatingShadow, Radius, Spacing, Tint, TintText } from '@/constants/theme';
import { signOut, useSession } from '@/features/auth/session';
import { pickAndSaveProfilePhoto, removeProfilePhoto, useProfilePhotos } from '@/features/profile/photo';
import { useTheme } from '@/hooks/use-theme';

const BLUE = Tint;
const LINK = TintText;
/**
 * The menu grows out of the profile button it was opened from (top right),
 * instead of just fading in, so it's clear where it came from.
 */
const GROW_FROM_BUTTON = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.85 }] },
  100: { opacity: 1, transform: [{ scale: 1 }] },
}).duration(200);

const ROLE_LABEL = { family: 'Family', instructor: 'Instructor', manager: 'Manager' } as const;

/** "Coach Rowan Tide" -> "RT", "Pat" -> "P". */
export function initialsOf(name?: string) {
  return (name ?? '')
    .replace(/^Coach\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => Array.from(w)[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/**
 * A round profile picture, or a navy circle with the person's initials when
 * there isn't one (a plain person shape if there is no name yet either).
 */
export function Avatar({ photo, size = 32, label, name }: { photo?: string; size?: number; label?: string; name?: string }) {
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (!photo) {
    const letters = initialsOf(name);
    return (
      <View style={[styles.icon, box]} accessibilityLabel={label} role={label ? 'img' : undefined}>
        {letters ? (
          <ThemedText style={[styles.initials, { fontSize: Math.round(size * 0.38), lineHeight: Math.round(size * 0.5) }]}>
            {letters}
          </ThemedText>
        ) : (
          <View style={styles.person}>
            <View style={[styles.head, { width: size * 0.3, height: size * 0.3 }]} />
            <View style={[styles.body, { width: size * 0.56, height: size * 0.22 }]} />
          </View>
        )}
      </View>
    );
  }
  return (
    <Image source={photo} contentFit="cover" accessibilityLabel={label ?? 'Profile picture'} style={[styles.photo, box]} />
  );
}

/**
 * Person icon (or profile picture) for the top right of every signed-in view.
 * Tapping it opens a menu with who is signed in, profile picture, the family's
 * swimmer details, and Sign out.
 */
export function ProfileMenu() {
  const session = useSession();
  const theme = useTheme();
  const photos = useProfilePhotos();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!session) return null;
  const photo = photos[session.accountId];

  async function changePhoto(action: () => Promise<unknown>) {
    setError(undefined);
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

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
        <Avatar photo={photo} name={session.displayName} label="Your profile picture" />
      </PressScale>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          {/* Clicking outside closes; Escape does the same from the keyboard. */}
          <Pressable style={StyleSheet.absoluteFill} aria-hidden focusable={false} onPress={() => setOpen(false)} />
          <Animated.View
            role="dialog"
            aria-label="Account menu"
            entering={GROW_FROM_BUTTON}
            style={[styles.menu, { borderColor: theme.backgroundSelected, backgroundColor: theme.background }]}>
            <View style={[styles.menuHeader, styles.headerRow]}>
              <Avatar photo={photo} size={48} name={session.displayName} label="Your profile picture" />
              <View style={{ flex: 1 }}>
                <ThemedText type="smallBold">{session.displayName}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {ROLE_LABEL[session.role]}
                </ThemedText>
              </View>
            </View>
            <MenuItem
              label={busy ? 'Saving picture…' : photo ? 'Change profile picture' : 'Add a profile picture'}
              onPress={() => !busy && changePhoto(pickAndSaveProfilePhoto)}
            />
            {photo && !busy && <MenuItem label="Remove profile picture" onPress={() => changePhoto(removeProfilePhoto)} />}
            {error && (
              <ThemedText role="alert" type="small" style={styles.error}>
                {error}
              </ThemedText>
            )}
            <MenuItem
              label={session.role === 'family' ? 'Edit family and swimmers' : session.role === 'instructor' ? 'Edit profile and availability' : 'Edit my profile'}
              onPress={() => go(() => router.push('/setup'))}
            />
            {session.role === 'family' && (
              <MenuItem label="Edit swimmer’s details" onPress={() => go(() => router.push('/family/student'))} />
            )}
            <MenuItem label="Settings" onPress={() => go(() => router.push('/settings'))} />
            <MenuItem label="Sign out" onPress={() => go(signOut)} danger centered />
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

function MenuItem({ label, onPress, danger, centered }: { label: string; onPress: () => void; danger?: boolean; centered?: boolean }) {
  const theme = useTheme();
  return (
    <PressScale
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.menuItem,
        centered && styles.menuItemCentered,
        { borderTopColor: theme.backgroundSelected },
        pressed && { backgroundColor: theme.backgroundElement },
      ]}>
      <ThemedText style={[{ color: danger ? '#B4483C' : LINK }, centered && styles.centeredLabel]}>{label}</ThemedText>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  iconButton: { marginRight: Spacing.two },
  icon: {
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  initials: { color: '#ffffff', fontWeight: 800, letterSpacing: 0.3 },
  // A plain head-and-shoulders, for someone with no name yet.
  person: { alignItems: 'center', gap: 2 },
  head: { borderRadius: 999, backgroundColor: '#ffffff' },
  body: { borderTopLeftRadius: 999, borderTopRightRadius: 999, backgroundColor: '#ffffff' },
  backdrop: { flex: 1, backgroundColor: 'rgba(31, 42, 68, 0.25)', alignItems: 'flex-end' },
  menu: {
    transformOrigin: 'top right',
    marginTop: 96,
    marginRight: Spacing.three,
    width: 260,
    borderRadius: Radius.card,
    boxShadow: FloatingShadow,
    borderWidth: 1,
    overflow: 'hidden',
  },
  menuHeader: { padding: Spacing.three, gap: Spacing.half },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  photo: { borderWidth: 1.5, borderColor: '#ffffff', overflow: 'hidden' },
  error: { color: '#B4483C', paddingHorizontal: Spacing.three, paddingBottom: Spacing.two },
  menuItem: { paddingVertical: Spacing.two + Spacing.one, paddingHorizontal: Spacing.three, borderTopWidth: 1 },
  // Sign out, the last row: its label sits in the middle, with the same space
  // above and below it and on both sides.
  menuItemCentered: { alignItems: 'center', justifyContent: 'center', paddingVertical: Spacing.three },
  centeredLabel: { textAlign: 'center' },
});
