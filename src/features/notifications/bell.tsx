import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { CloseButton } from '@/components/close-button';
import { Icon } from '@/components/icons';
import { FadeInSoft, PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { GlassLayer } from '@/components/glass';
import { useHeroColors } from '@/components/hero';
import { BorderWidth, HEADER_MENU_TOP, Radius, Scale, Spacing } from '@/constants/theme';
import { getNotifications, markNotificationsRead } from '@/data/api';
import { useData } from '@/data/use-data';
import { useSession } from '@/features/auth/session';
import { useShadows, useTheme } from '@/hooks/use-theme';
import type { AppNotification } from '@/types/booking';

function ago(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const KIND_ICON = { request: 'inbox', trade: 'swap', note: 'feedback', payment: 'account' } as const;

/**
 * The bell at the top right: request decisions (approved or denied), trades,
 * and new praise or feedback. A red count shows what's unread; opening the
 * list marks everything read.
 */
export function NotificationBell({ onHero = false }: { onHero?: boolean }) {
  const session = useSession();
  const theme = useTheme();
  const hero = useHeroColors();
  const shadows = useShadows();
  const [open, setOpen] = useState(false);
  const { data } = useData(() => (session ? getNotifications() : Promise.resolve([] as AppNotification[])), [session?.accountId]);
  if (!session) return null;
  const list = data ?? [];
  const unread = list.filter((n) => !n.readAt).length;

  function show() {
    setOpen(true);
    if (unread) markNotificationsRead().catch(() => {});
  }

  /** A family's request decisions open My requests, where an approved lesson is booked. */
  const opensRequests = (n: AppNotification) => session.role === 'family' && n.kind === 'request';
  function openRequests() {
    setOpen(false);
    router.navigate({ pathname: '/family', params: { section: 'requests' } });
  }

  return (
    <>
      <PressScale
        accessibilityRole="button"
        accessibilityLabel={unread ? `Notifications, ${unread} new` : 'Notifications'}
        onPress={show}
        hitSlop={4}
        style={styles.button}>
        <Icon name="bell" size={20} color={onHero ? hero.text : theme.textSecondary} />
        {unread > 0 && (
          <Animated.View key={unread} entering={FadeInSoft} style={[styles.badge, { backgroundColor: theme.dangerFill }]}>
            <ThemedText themeColor="onTint" style={styles.badgeText}>{unread > 9 ? '9+' : unread}</ThemedText>
          </Animated.View>
        )}
      </PressScale>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={[styles.backdrop, { backgroundColor: theme.scrim }]}>
          {/* Tapping outside closes. A sibling, not a parent, so taps and scrolls inside the panel don't close it. */}
          <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Close notifications" onPress={() => setOpen(false)} />
          <Animated.View
            entering={FadeInSoft}
            role="dialog"
            aria-label="Notifications"
            style={[styles.panel, { borderColor: theme.glassBorder, boxShadow: shadows.floating }]}>
            <GlassLayer />
            <View style={styles.head}>
              <ThemedText type="smallBold" style={{ flex: 1 }}>
                Notifications
              </ThemedText>
              <CloseButton label="Close notifications" onPress={() => setOpen(false)} />
            </View>
            <ScrollView style={{ maxHeight: 420 }}>
              {list.length === 0 && (
                <ThemedText type="small" themeColor="textSecondary" style={styles.empty}>
                  Nothing yet. You’ll see decisions on requests, trades and new feedback here.
                </ThemedText>
              )}
              {list.map((n, i) => (
                <Animated.View
                  key={n.id}
                  entering={FadeInSoft}
                  style={[styles.item, { borderTopColor: theme.backgroundSelected }, !n.readAt && { backgroundColor: theme.tintSoft }]}>
                  <PressScale
                    accessibilityRole={opensRequests(n) ? 'link' : undefined}
                    disabled={!opensRequests(n)}
                    onPress={openRequests}
                    scaleTo={0.99}
                    containerStyle={{ flex: 1 }}
                    style={styles.itemBody}>
                    <Icon name={KIND_ICON[n.kind] ?? 'bell'} size={18} color={theme.link} />
                    <View style={{ flex: 1 }}>
                      <ThemedText type="smallBold">{n.title}</ThemedText>
                      {!!n.body && <ThemedText type="small">{n.body}</ThemedText>}
                      <ThemedText type="small" themeColor="textSecondary">
                        {ago(n.createdAt)}
                      </ThemedText>
                      {opensRequests(n) && <ThemedText type="linkPrimary">Open My requests</ThemedText>}
                    </View>
                  </PressScale>
                </Animated.View>
              ))}
            </ScrollView>
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  button: { marginRight: Spacing.one, width: 40, height: 48, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 4,
    right: 2,
    minWidth: 18,
    height: 18,
    borderRadius: 4,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { ...Scale.caption, fontWeight: 600 },
  backdrop: { flex: 1, alignItems: 'flex-end' },
  panel: {
    marginTop: HEADER_MENU_TOP,
    marginRight: Spacing.three,
    width: 340,
    maxWidth: '92%',
    borderRadius: Radius.card,
    borderWidth: BorderWidth,
    overflow: 'hidden',
  },
  head: { padding: Spacing.three, flexDirection: 'row', alignItems: 'center' },
  empty: { padding: Spacing.three },
  item: { flexDirection: 'row', padding: Spacing.three, borderTopWidth: BorderWidth },
  itemBody: { flexDirection: 'row', gap: Spacing.two },
});
