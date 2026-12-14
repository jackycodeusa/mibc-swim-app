import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { contactMailto } from '@/constants/club';
import { FloatingShadow, Radius, Spacing, Tint, TintText } from '@/constants/theme';
import { signOut, useSession } from '@/features/auth/session';
import { pickAndSaveProfilePhoto, removeProfilePhoto, useProfilePhotos } from '@/features/profile/photo';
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

/** A round profile picture, or the person icon when there isn't one. */
export function Avatar({ photo, size = 32, label }: { photo?: string; size?: number; label?: string }) {
  if (!photo) return size === 32 ? <PersonIcon /> : <View style={[styles.icon, { width: size, height: size, borderRadius: size / 2 }]}><PersonIcon /></View>;
  return (
    <Image
      source={photo}
      contentFit="cover"
      accessibilityLabel={label ?? 'Profile picture'}
      style={[styles.photo, { width: size, height: size, borderRadius: size / 2 }]}
    />
  );
}

/**
 * Person icon (or profile picture) for the top right of every signed-in view.
 * Tapping it opens a menu with who is signed in, profile picture, the family's
 * student details, and Sign out.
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
        <Avatar photo={photo} label="Your profile picture" />
      </PressScale>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          {/* Clicking outside closes; Escape does the same from the keyboard. */}
          <Pressable style={StyleSheet.absoluteFill} aria-hidden focusable={false} onPress={() => setOpen(false)} />
          <Animated.View
            role="dialog"
            aria-label="Account menu"
            entering={FadeInUp.duration(180)}
            style={[styles.menu, { borderColor: theme.backgroundSelected, backgroundColor: theme.background }]}>
            <View style={[styles.menuHeader, styles.headerRow]}>
              <Avatar photo={photo} size={48} label="Your profile picture" />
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
              <MenuItem label="Edit student's details" onPress={() => go(() => router.push('/family/student'))} />
            )}
            <MenuItem
              label="Request account deletion"
              onPress={() =>
                go(() =>
                  Linking.openURL(
                    contactMailto(
                      'Account deletion request',
                      `Please delete my MIBC Swim account${session.memberId ? ` (member ID ${session.memberId})` : ''} and the information in it.\n\nName: ${session.displayName}`,
                    ),
                  ),
                )
              }
            />
            <MenuItem label="Sign out" onPress={() => go(signOut)} danger />
          </Animated.View>
        </View>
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
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  photo: { borderWidth: 1.5, borderColor: '#ffffff' },
  error: { color: '#B4483C', paddingHorizontal: Spacing.three, paddingBottom: Spacing.two },
  menuItem: { paddingVertical: Spacing.two + Spacing.one, paddingHorizontal: Spacing.three, borderTopWidth: 1 },
});
