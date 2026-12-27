import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import Animated, { Keyframe } from 'react-native-reanimated';

import { AlertText } from '@/components/alert-text';
import { Avatar, initialsOf } from '@/components/avatar';
import { Backdrop } from '@/components/backdrop';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { GlassLayer } from '@/components/glass';
import { BorderWidth, font, HEADER_MENU_TOP, Radius, Spacing } from '@/constants/theme';
import { signOut, useSession } from '@/features/auth/session';
import { usePhotoLookup } from '@/data/lookup';
import { pickAndSaveProfilePhoto, removeProfilePhoto } from '@/features/profile/photo';
import { useControlHeight, useDense } from '@/hooks/use-dense';
import { useShadows, useTheme } from '@/hooks/use-theme';

/**
 * The menu grows out of the profile button it was opened from (top right),
 * instead of just fading in, so it's clear where it came from.
 */
const GROW_FROM_BUTTON = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.85 }] },
  100: { opacity: 1, transform: [{ scale: 1 }] },
}).duration(200);

const ROLE_LABEL = { family: 'Family', instructor: 'Instructor', manager: 'Manager' } as const;

export function ProfileMenu() {
  const session = useSession();
  const theme = useTheme();
  const shadows = useShadows();
  const photoOf = usePhotoLookup();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!session) return null;
  const photo = photoOf(session.accountId);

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
        // The initials are part of the name, so voice control finds the button by what it shows.
        accessibilityLabel={['Account menu', photo ? '' : initialsOf(session.displayName)].filter(Boolean).join(', ')}
        onPress={() => setOpen(true)}
        hitSlop={4}
        style={styles.iconButton}>
        <Avatar photo={photo} name={session.displayName} label="Your profile picture" />
      </PressScale>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} aria-label="Account menu">
        <View style={[styles.backdrop, { backgroundColor: theme.scrim }]}>
          {/* Clicking outside closes; Escape does the same from the keyboard. */}
          <Backdrop onPress={() => setOpen(false)} />
          <Animated.View
            entering={GROW_FROM_BUTTON}
            style={[styles.menu, { borderColor: theme.glassBorder, boxShadow: shadows.floating }]}>
            <GlassLayer />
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
              <AlertText style={styles.error}>{error}</AlertText>
            )}
            <MenuItem
              label={session.role === 'family' ? 'Edit family and swimmers' : session.role === 'instructor' ? 'Edit profile and availability' : 'Edit my profile'}
              onPress={() => go(() => router.push('/setup'))}
            />
            {session.role === 'family' && (
              <MenuItem label="Edit swimmer’s details" onPress={() => go(() => router.push('/family/student'))} />
            )}
            <MenuItem label="Settings" onPress={() => go(() => router.push('/settings'))} />
            <MenuItem label="Sign out" onPress={() => go(signOut)} danger />
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

function MenuItem({ label, onPress, danger }: { label: string; onPress: () => void; danger?: boolean }) {
  const theme = useTheme();
  const dense = useDense();
  const minHeight = useControlHeight();
  return (
    <PressScale
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed, hovered }) => [
        styles.menuItem,
        { minHeight, borderTopColor: theme.backgroundSelected },
        (hovered || pressed) && { backgroundColor: theme.backgroundElement },
      ]}>
      <ThemedText type={dense ? 'small' : 'default'} style={{ color: danger ? theme.danger : theme.link, ...font(500) }}>{label}</ThemedText>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  iconButton: { width: 40, height: 48, marginRight: Spacing.one, alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, alignItems: 'flex-end' },
  menu: {
    transformOrigin: 'top right',
    marginTop: HEADER_MENU_TOP,
    marginRight: Spacing.three,
    width: 264,
    // Keeps the last row clear of the round corners.
    paddingBottom: Spacing.two,
    borderRadius: Radius.card,
    borderWidth: BorderWidth,
    overflow: 'hidden',
  },
  menuHeader: { padding: Spacing.three, gap: Spacing.one },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  error: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.two },
  menuItem: { justifyContent: 'center', paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, borderTopWidth: BorderWidth },
});
