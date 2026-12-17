import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Colors, FloatingShadow, font, Motion, Radius, Spacing } from '@/constants/theme';
import { deleteAccount, signOut, useSession } from '@/features/auth/session';
import { pickAndSaveProfilePhoto, removeProfilePhoto, useProfilePhotos } from '@/features/profile/photo';
import { useTheme } from '@/hooks/use-theme';

const C = Colors.light;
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
 * A round profile picture, or a soft navy circle with the person's initials in
 * navy when there isn't one.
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
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [typed, setTyped] = useState('');
  if (!session) return null;
  const typedOk = typed.trim().toUpperCase() === 'DELETE';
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
    close();
    action();
  }

  function close() {
    setOpen(false);
    setConfirmDelete(false);
    setTyped('');
    setError(undefined);
  }

  async function removeAccount() {
    setError(undefined);
    setBusy(true);
    try {
      await deleteAccount(typed);
      close();
      router.replace('/');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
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

      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <View style={styles.backdrop}>
          {/* Clicking outside closes; Escape does the same from the keyboard. */}
          <Pressable style={StyleSheet.absoluteFill} aria-hidden focusable={false} onPress={close} />
          <Animated.View
            role="dialog"
            aria-label="Account menu"
            entering={FadeInUp.duration(Motion.menu)}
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
            {confirmDelete ? (
              <View style={[styles.confirm, { borderTopColor: theme.backgroundSelected }]}>
                <ThemedText type="smallBold">Delete your account?</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {session.role === 'family'
                    ? 'This removes your sign-in, contact details and swimmers’ details, and cancels requests that aren’t booked yet. Paid lesson records stay with the club without your names.'
                    : 'This removes your sign-in and profile details. Past lesson records stay with the club.'}{' '}
                  This can’t be undone.
                </ThemedText>
                <TextInput
                  value={typed}
                  onChangeText={setTyped}
                  placeholder="Type DELETE"
                  placeholderTextColor={theme.textSecondary}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  accessibilityLabel="Type DELETE to confirm"
                  style={[styles.input, { color: theme.text, borderColor: theme.inputBorder }]}
                />
                {error && (
                  <ThemedText role="alert" type="small" style={{ color: theme.danger }}>
                    {error}
                  </ThemedText>
                )}
                <View style={styles.confirmRow}>
                  <PressScale accessibilityRole="button" onPress={() => setConfirmDelete(false)} style={styles.confirmButton}>
                    <ThemedText style={{ color: theme.link, ...font(500) }}>Keep account</ThemedText>
                  </PressScale>
                  <PressScale
                    accessibilityRole="button"
                    disabled={busy || !typedOk}
                    onPress={removeAccount}
                    style={[styles.confirmButton, styles.dangerButton, (busy || !typedOk) && { opacity: 0.4 }]}>
                    <ThemedText style={styles.dangerText}>{busy ? 'Deleting…' : 'Delete'}</ThemedText>
                  </PressScale>
                </View>
              </View>
            ) : (
              <>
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
              <MenuItem label="Sign out" onPress={() => go(signOut)} />
              {/* Kept apart from Sign out, behind a divider and in quieter type, so it isn't tapped by mistake. */}
              <View style={[styles.divider, { backgroundColor: theme.backgroundSelected }]} />
              <MenuItem label="Delete account" onPress={() => setConfirmDelete(true)} danger />
              </>
            )}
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
        danger && styles.dangerItem,
        pressed && { backgroundColor: theme.backgroundElement },
      ]}>
      <ThemedText type={danger ? 'small' : 'default'} style={{ color: danger ? theme.danger : theme.link, ...font(danger ? 400 : 500) }}>
        {label}
      </ThemedText>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  iconButton: { marginRight: Spacing.two },
  icon: {
    backgroundColor: C.tintSoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  initials: { color: C.tint, ...font(600), letterSpacing: 0.2 },
  // A plain head-and-shoulders, for someone with no name yet.
  person: { alignItems: 'center', gap: 2 },
  head: { borderRadius: 999, backgroundColor: C.tint },
  body: { borderTopLeftRadius: 999, borderTopRightRadius: 999, backgroundColor: C.tint },
  backdrop: { flex: 1, backgroundColor: 'rgba(31, 42, 68, 0.25)', alignItems: 'flex-end' },
  menu: {
    marginTop: 96,
    marginRight: Spacing.three,
    width: 260,
    borderRadius: Radius.card,
    boxShadow: FloatingShadow,
    borderWidth: BorderWidth,
    overflow: 'hidden',
  },
  menuHeader: { padding: Spacing.three, gap: Spacing.half },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  photo: { borderWidth: BorderWidth, borderColor: C.backgroundSelected, overflow: 'hidden' },
  error: { color: C.danger, paddingHorizontal: Spacing.three, paddingBottom: Spacing.two },
  confirm: { padding: Spacing.three, gap: Spacing.two, borderTopWidth: BorderWidth },
  input: { borderWidth: BorderWidth, borderRadius: Radius.small, padding: Spacing.two, fontSize: 16 },
  confirmRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.two },
  confirmButton: { minHeight: 44, paddingHorizontal: Spacing.three, borderRadius: Radius.small, justifyContent: 'center' },
  dangerButton: { backgroundColor: C.danger },
  dangerText: { color: C.onTint, ...font(600) },
  menuItem: { minHeight: 44, justifyContent: 'center', paddingVertical: Spacing.two + Spacing.one, paddingHorizontal: Spacing.three, borderTopWidth: BorderWidth },
  // The divider above Delete account does the separating, so it has no border of its own.
  dangerItem: { borderTopWidth: 0 },
  divider: { height: BorderWidth, marginTop: Spacing.two },
});
