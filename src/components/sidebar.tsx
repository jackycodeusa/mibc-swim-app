import { router, useGlobalSearchParams, usePathname, type Href } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { BackHandler, Linking, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ClubLogo } from '@/components/club-logo';
import { Icon, type IconName } from '@/components/icons';
import { PressScale } from '@/components/motion';
import { Avatar } from '@/components/profile-menu';
import { ThemedText } from '@/components/themed-text';
import { contactMailto } from '@/constants/club';
import { deviceStore } from '@/data/device-store';
import { FloatingShadow, Radius, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useProfilePhotos } from '@/features/profile/photo';
import { QuoteRotator } from '@/features/quotes/quote-rotator';
import { useTheme } from '@/hooks/use-theme';
import { openSection } from '@/features/navigation/go';

/**
 * The app's main navigation. On a wide screen (a computer or a big tablet) a
 * slim sidebar stays on the left all the time; its menu button folds it down
 * to a narrow strip of icons and back. On a phone it's a three-line menu
 * button at the top left: tap it and the lines spin into an X while a sidebar
 * slides in from the left, its sections dropping in one after another. Each
 * role (family, instructor, manager) passes its own groups of sections.
 */

export interface NavItem {
  key: string;
  label: string;
  icon: IconName;
  /** A small number badge, e.g. requests waiting. Hidden at 0. */
  count?: number;
  /** A section of the role's home screen (shown with ?section=key). */
  section?: string;
  /** Or a separate screen to open. */
  href?: Href;
  /** Or something to do, like signing out. */
  onPress?: () => void;
  danger?: boolean;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

const OPEN_MS = 420;
const CLOSE_MS = 260;
const EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1);
const EASE_IN = Easing.bezier(0.4, 0, 0.7, 0.2);

/** From this window width up, the sidebar stays on screen next to the page. */
const DOCK_AT = 1024;
const DOCK_WIDTH = 240;
const RAIL_WIDTH = 60;
const FOLD_MS = 240;
const FOLD_KEY = 'mibc.sidebar.folded';

interface SidebarState {
  open: boolean;
  setOpen: (open: boolean) => void;
  progress: SharedValue<number>;
  /** The sidebar is always on screen (wide windows). */
  docked: boolean;
  /** Docked and folded down to icons. */
  folded: boolean;
  setFolded: (folded: boolean) => void;
}

const SidebarContext = createContext<SidebarState | null>(null);

/**
 * The section of the home screen that is showing, from the address (?section=).
 * An unknown section (a mistyped or old link) shows the fallback.
 */
export function useSection<T extends string>(fallback: T, known: readonly { key: T }[]): T {
  const { section } = useGlobalSearchParams<{ section?: string }>();
  return known.find((s) => s.key === section)?.key ?? fallback;
}

/** Wraps a role's screens and draws the sidebar over them. */
export function SidebarProvider({
  home,
  groups,
  defaultSection,
  children,
}: {
  /** The role's home path, e.g. '/instructor'. */
  home: string;
  groups: NavGroup[];
  defaultSection: string;
  children: ReactNode;
}) {
  const [open, setOpenState] = useState(false);
  const [mounted, setMounted] = useState(false);
  const progress = useSharedValue(0);
  const { width } = useWindowDimensions();
  const docked = width >= DOCK_AT;
  // Remember a folded sidebar on this device. (Role screens only show after
  // sign-in, so the server never draws this and there's nothing to match.)
  const [folded, setFoldedState] = useState(() => {
    try {
      return deviceStore.getItem(FOLD_KEY) === '1';
    } catch {
      return false;
    }
  });
  const setFolded = useCallback((next: boolean) => {
    setFoldedState(next);
    try {
      deviceStore.setItem(FOLD_KEY, next ? '1' : '0');
    } catch {}
  }, []);

  const setOpen = useCallback(
    (next: boolean) => {
      setOpenState(next);
      if (next) setMounted(true);
      progress.set(withTiming(next ? 1 : 0, { duration: next ? OPEN_MS : CLOSE_MS, easing: next ? EASE_OUT : EASE_IN }));
    },
    [progress],
  );

  // Growing the window past the breakpoint docks the sidebar, so close the sliding one.
  useEffect(() => {
    if (!docked || !open) return;
    const t = setTimeout(() => setOpen(false), 0);
    return () => clearTimeout(t);
  }, [docked, open, setOpen]);

  // Take the sidebar off the screen once it has slid away.
  useEffect(() => {
    if (open) return;
    const t = setTimeout(() => setMounted(false), CLOSE_MS + 40);
    return () => clearTimeout(t);
  }, [open]);

  // Escape on a computer, the back button on Android.
  useEffect(() => {
    if (!open) return;
    if (Platform.OS === 'web') {
      const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [open, setOpen]);

  const value = useMemo(
    () => ({ open, setOpen, progress, docked, folded, setFolded }),
    [open, setOpen, progress, docked, folded, setFolded],
  );

  return (
    <SidebarContext.Provider value={value}>
      {docked ? (
        <View style={[styles.fill, styles.dockRow]}>
          <DockedSidebar home={home} groups={groups} defaultSection={defaultSection} />
          <View style={styles.fill}>{children}</View>
        </View>
      ) : (
        <View style={styles.fill}>
          {children}
          {mounted && <SidebarPanel home={home} groups={groups} defaultSection={defaultSection} />}
        </View>
      )}
    </SidebarContext.Provider>
  );
}

/** Which row is the current page, and what tapping a row does. Shared by both sidebars. */
function useNavRows(home: string, groups: NavGroup[], defaultSection: string, beforeMove: () => void) {
  const pathname = usePathname();
  const sections = useMemo(
    () => groups.flatMap((g) => g.items.filter((i) => i.section).map((i) => ({ key: i.section! }))),
    [groups],
  );
  const section = useSection(defaultSection, sections);

  function isActive(item: NavItem) {
    if (item.section) return pathname === home && section === item.section;
    if (item.href && typeof item.href === 'string') return pathname === item.href;
    return false;
  }

  function choose(item: NavItem, delay = 120) {
    beforeMove();
    if (item.onPress) return item.onPress();
    if (item.section) {
      openSection(home, item.section, pathname);
      return;
    }
    if (item.href && !isActive(item)) {
      // Let a sliding sidebar start moving away before the next screen opens.
      if (delay) setTimeout(() => router.push(item.href!), delay);
      else router.push(item.href);
    }
  }

  const homeItem = groups.flatMap((g) => g.items).find((i) => i.section === defaultSection);
  const homeLabel = homeItem?.label ?? 'home';
  function goHome(delay?: number) {
    if (homeItem) return choose(homeItem, delay);
    beforeMove();
    router.dismissTo({ pathname: home as never, params: { section: defaultSection } });
  }

  return { isActive, choose, goHome, homeLabel };
}

/**
 * The sidebar that stays next to the page on a wide screen: slim, quiet rows
 * with no shadow or dimmed backdrop. Its menu button folds it to icons only.
 */
function DockedSidebar({ home, groups, defaultSection }: { home: string; groups: NavGroup[]; defaultSection: string }) {
  const ctx = useContext(SidebarContext)!;
  const { folded, setFolded } = ctx;
  const theme = useTheme();
  const { isActive, choose, goHome, homeLabel } = useNavRows(home, groups, defaultSection, () => {});
  const fold = useSharedValue(folded ? 1 : 0);
  useEffect(() => {
    fold.set(withTiming(folded ? 1 : 0, { duration: FOLD_MS, easing: EASE_OUT }));
  }, [folded, fold]);
  const box = useAnimatedStyle(() => ({ width: interpolate(fold.get(), [0, 1], [DOCK_WIDTH, RAIL_WIDTH]) }));
  const words = useAnimatedStyle(() => ({ opacity: interpolate(fold.get(), [0, 0.5], [1, 0], 'clamp') }));
  const spin = useSharedValue(0);

  return (
    <Animated.View style={[styles.dock, { backgroundColor: theme.background, borderRightColor: theme.backgroundSelected }, box]}>
      <View style={[styles.dockTop, { borderBottomColor: theme.tint }]}>
        <PressScale
          accessibilityRole="button"
          accessibilityLabel={folded ? 'Show menu labels' : 'Fold menu to icons'}
          accessibilityState={{ expanded: !folded }}
          aria-expanded={!folded}
          hitSlop={4}
          onPress={() => setFolded(!folded)}
          style={({ hovered }) => [styles.dockToggle, hovered && { backgroundColor: theme.backgroundElement }]}>
          <MenuGlyph progress={spin} color={theme.text} />
        </PressScale>
        {!folded && (
          <Animated.View style={[styles.dockLogoWrap, words]}>
            {/* The club logo goes back to the first page (Overview for families). */}
            <PressScale
              accessibilityRole="button"
              accessibilityLabel={`Go to ${homeLabel}`}
              scaleTo={0.97}
              onPress={() => goHome(0)}
              style={({ hovered }) => [styles.logoButton, hovered && { backgroundColor: theme.backgroundElement }]}>
              <ClubLogo height={22} align="flex-start" />
            </PressScale>
          </Animated.View>
        )}
      </View>

      <ScrollView role="navigation" aria-label="Main" contentContainerStyle={styles.dockGroups} showsVerticalScrollIndicator={false}>
        {groups.map((group, g) => (
          <View key={group.title} style={g ? styles.dockGroup : styles.dockGroupFirst}>
            {folded ? (
              g > 0 && <View style={[styles.dockRule, { backgroundColor: theme.backgroundElement }]} />
            ) : (
              <Animated.View style={words}>
                <ThemedText type="small" themeColor="textSecondary" style={styles.dockGroupTitle} numberOfLines={1}>
                  {group.title.toUpperCase()}
                </ThemedText>
              </Animated.View>
            )}
            {group.items.map((item) => (
              <DockRow key={item.key} item={item} active={isActive(item)} folded={folded} onPress={() => choose(item, 0)} />
            ))}
          </View>
        ))}
      </ScrollView>

      {!folded && (
        <Animated.View style={[styles.dockFooter, { borderTopColor: theme.backgroundElement }, words]}>
          {ABOUT_GROUP.items.map((item, i) => (
            <View key={item.key} style={styles.dockFooterItem}>
              {i > 0 && (
                <ThemedText type="small" themeColor="textSecondary" style={styles.dockFooterText} aria-hidden>
                  ·
                </ThemedText>
              )}
              <PressScale
                accessibilityRole="link"
                scaleTo={0.97}
                onPress={() => choose(item, 0)}
                style={({ hovered }) => [styles.dockFooterLink, hovered && { backgroundColor: theme.backgroundElement }]}>
                <ThemedText type="small" themeColor="textSecondary" style={styles.dockFooterText}>
                  {item.key === 'privacy' ? 'Privacy' : item.key === 'terms' ? 'Terms' : 'Contact'}
                </ThemedText>
              </PressScale>
            </View>
          ))}
        </Animated.View>
      )}
    </Animated.View>
  );
}

function DockRow({ item, active, folded, onPress }: { item: NavItem; active: boolean; folded: boolean; onPress: () => void }) {
  const theme = useTheme();
  const color = item.danger ? theme.danger : active ? theme.tint : theme.text;
  return (
    <PressScale
      accessibilityRole={item.onPress ? 'button' : 'link'}
      accessibilityLabel={folded ? `${item.label}${item.count ? `, ${item.count}` : ''}` : undefined}
      accessibilityState={{ selected: active }}
      aria-current={active ? 'page' : undefined}
      scaleTo={0.97}
      onPress={onPress}
      style={({ pressed, hovered }) => [
        styles.dockRow_,
        folded && styles.dockRowFolded,
        (hovered || pressed) && { backgroundColor: theme.backgroundElement },
        active && { backgroundColor: theme.tintSoft },
      ]}>
      {active && <View style={[styles.dockActiveBar, { backgroundColor: theme.tint }]} />}
      <View>
        <Icon name={item.icon} size={18} color={item.danger ? theme.danger : active ? theme.tint : theme.textSecondary} />
        {folded && !!item.count && (
          <ThemedText style={[styles.dockBadge, { backgroundColor: theme.tint, color: theme.onTint }]}>
            {item.count > 9 ? '9+' : item.count}
          </ThemedText>
        )}
      </View>
      {!folded && (
        <>
          <ThemedText style={[styles.dockLabel, { color }, active && styles.rowLabelActive]} numberOfLines={1}>
            {item.label}
          </ThemedText>
          {!!item.count && (
            <ThemedText style={[styles.dockCount, { backgroundColor: theme.tintSoft, color: theme.tint }]}>{item.count}</ThemedText>
          )}
        </>
      )}
    </PressScale>
  );
}

/** Three lines that turn into an X, spinning half a turn on the way. */
function MenuGlyph({ progress, color }: { progress: SharedValue<number>; color: string }) {
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${progress.get() * 180}deg` }] }));
  const top = useAnimatedStyle(() => ({
    transform: [{ translateY: progress.get() * 6 }, { rotate: `${progress.get() * 45}deg` }],
  }));
  const middle = useAnimatedStyle(() => ({
    opacity: 1 - progress.get(),
    transform: [{ scaleX: 1 - progress.get() }],
  }));
  const bottom = useAnimatedStyle(() => ({
    transform: [{ translateY: progress.get() * -6 }, { rotate: `${progress.get() * -45}deg` }],
  }));
  return (
    <Animated.View style={[styles.glyph, spin]}>
      <Animated.View style={[styles.bar, { backgroundColor: color }, top]} />
      <Animated.View style={[styles.bar, { backgroundColor: color }, middle]} />
      <Animated.View style={[styles.bar, { backgroundColor: color }, bottom]} />
    </Animated.View>
  );
}

/** The menu button for the top left of each role's home screen. A docked sidebar has its own. */
export function MenuButton() {
  const ctx = useContext(SidebarContext);
  const theme = useTheme();
  if (!ctx || ctx.docked) return null;
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={ctx.open ? 'Close menu' : 'Open menu'}
      accessibilityState={{ expanded: ctx.open }}
      aria-expanded={ctx.open}
      hitSlop={8}
      onPress={() => ctx.setOpen(!ctx.open)}
      style={({ hovered }) => [styles.menuButton, hovered && { backgroundColor: theme.backgroundElement }]}>
      <MenuGlyph progress={ctx.progress} color={theme.text} />
    </PressScale>
  );
}

function SidebarPanel({ home, groups, defaultSection }: { home: string; groups: NavGroup[]; defaultSection: string }) {
  const ctx = useContext(SidebarContext)!;
  const { progress, setOpen } = ctx;
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const width = Math.min(312, Math.round(screenWidth * 0.84));
  const { isActive, choose, goHome, homeLabel } = useNavRows(home, groups, defaultSection, () => setOpen(false));
  const session = useSession();
  const photos = useProfilePhotos();

  const backdrop = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const panel = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(progress.get(), [0, 1], [-width - 24, 0]) }],
    borderTopRightRadius: interpolate(progress.get(), [0, 1], [60, Radius.sheet]),
    borderBottomRightRadius: interpolate(progress.get(), [0, 1], [60, Radius.sheet]),
  }));

  const panelRef = useRef<ComponentRef<typeof Animated.View>>(null);
  useFocusTrap(panelRef, ctx.open);

  let index = 0;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={ctx.open ? 'auto' : 'none'}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdrop]}>
        {/* Clicking outside closes; keyboard and screen reader users have the close button instead. */}
        <Pressable style={styles.fill} aria-hidden focusable={false} onPress={() => setOpen(false)} />
      </Animated.View>

      <Animated.View
        ref={panelRef}
        role="dialog"
        aria-modal
        aria-label="Menu"
        style={[
          styles.panel,
          { width, backgroundColor: theme.background, borderColor: theme.backgroundSelected, paddingTop: insets.top },
          panel,
        ]}>
        <View style={styles.panelTop}>
          <PressScale
            accessibilityRole="button"
            accessibilityLabel="Close menu"
            hitSlop={8}
            onPress={() => setOpen(false)}
            style={({ hovered }) => [styles.menuButton, hovered && { backgroundColor: theme.backgroundElement }]}>
            <MenuGlyph progress={progress} color={theme.text} />
          </PressScale>
          {/* The club logo goes back to the first page (Overview for families). */}
          <PressScale
            accessibilityRole="button"
            accessibilityLabel={`Go to ${homeLabel}`}
            scaleTo={0.97}
            onPress={() => goHome()}
            style={({ hovered }) => [styles.logoButton, hovered && { backgroundColor: theme.backgroundElement }]}>
            <ClubLogo height={26} align="flex-start" />
          </PressScale>
        </View>

        {session && (
          <Stagger progress={progress} index={index++}>
            <View style={[styles.who, { backgroundColor: theme.page }]}>
              <Avatar photo={photos[session.accountId]} size={40} name={session.displayName} label="Your profile picture" />
              <View style={styles.whoText}>
                <ThemedText type="smallBold" numberOfLines={1}>
                  {session.displayName}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {session.role === 'family' ? 'Family' : session.role === 'instructor' ? 'Instructor' : 'Manager'}
                </ThemedText>
              </View>
            </View>
          </Stagger>
        )}

        <ScrollView
          role="navigation"
          aria-label="Main"
          contentContainerStyle={[styles.groups, { paddingBottom: insets.bottom + Spacing.four }]}>
          {[...groups, ABOUT_GROUP].map((group) => (
            <View key={group.title} style={styles.group}>
              <Stagger progress={progress} index={index++}>
                <ThemedText type="small" themeColor="textSecondary" style={styles.groupTitle}>
                  {group.title.toUpperCase()}
                </ThemedText>
              </Stagger>
              {group.items.map((item) => (
                <Stagger key={item.key} progress={progress} index={index++}>
                  <SidebarRow item={item} active={isActive(item)} onPress={() => choose(item)} />
                </Stagger>
              ))}
            </View>
          ))}
          {/* A swim or science quote in the space under the menu. */}
          <Stagger progress={progress} index={index++}>
            <View style={[styles.quote, { borderTopColor: theme.backgroundSelected }]}>
              {ctx.open && <QuoteRotator compact align="left" />}
            </View>
          </Stagger>
        </ScrollView>
      </Animated.View>
    </View>
  );
}

/** Policy pages and the club contact, at the bottom of every role's menu. */
const ABOUT_GROUP: NavGroup = {
  title: 'About',
  items: [
    { key: 'privacy', href: '/privacy' as Href, label: 'Privacy Policy', icon: 'note' },
    { key: 'terms', href: '/terms' as Href, label: 'Terms of Use', icon: 'note' },
    { key: 'contact', label: 'Contact the club', icon: 'inbox', onPress: () => Linking.openURL(contactMailto('MIBC Swim question')) },
  ],
};

/**
 * Web keyboard support for the open sidebar: focus moves into it, Tab and
 * Shift+Tab stay inside it, and focus goes back where it was on close.
 */
function useFocusTrap(ref: { current: unknown }, open: boolean) {
  useEffect(() => {
    if (Platform.OS !== 'web' || !open) return;
    const panel = ref.current as unknown as HTMLElement | null;
    if (!panel) return;
    const previous = document.activeElement as HTMLElement | null;
    const focusables = () =>
      Array.from(panel.querySelectorAll<HTMLElement>('a[href], button, input, [tabindex]:not([tabindex="-1"])')).filter(
        (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true',
      );
    const t = setTimeout(() => focusables()[0]?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const list = focusables();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (!active || !panel.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey, true);
      if (previous && document.contains(previous)) previous.focus();
    };
  }, [ref, open]);
}

/** Each row drops in a moment after the one above it, so the menu "pours" down. */
function Stagger({ progress, index, children }: { progress: SharedValue<number>; index: number; children: ReactNode }) {
  const start = Math.min(0.15 + index * 0.035, 0.6);
  const style = useAnimatedStyle(() => {
    const p = interpolate(progress.get(), [start, start + 0.4], [0, 1], 'clamp');
    return { opacity: p, transform: [{ translateY: (1 - p) * -14 }, { translateX: (1 - p) * -10 }] };
  });
  return <Animated.View style={style}>{children}</Animated.View>;
}

function SidebarRow({ item, active, onPress }: { item: NavItem; active: boolean; onPress: () => void }) {
  const theme = useTheme();
  const color = item.danger ? theme.danger : active ? theme.tint : theme.text;
  return (
    <PressScale
      accessibilityRole={item.onPress ? 'button' : 'link'}
      accessibilityState={{ selected: active }}
      aria-current={active ? 'page' : undefined}
      scaleTo={0.97}
      onPress={onPress}
      style={({ pressed, hovered }) => [
        styles.row,
        (hovered || pressed) && { backgroundColor: theme.backgroundElement },
        active && { backgroundColor: theme.tintSoft },
      ]}>
      {active && <View style={[styles.activeBar, { backgroundColor: theme.tint }]} />}
      <Icon name={item.icon} color={item.danger ? theme.danger : active ? theme.tint : theme.textSecondary} />
      <ThemedText style={[styles.rowLabel, { color }, active && styles.rowLabelActive]} numberOfLines={1}>
        {item.label}
      </ThemedText>
      {!!item.count && (
        <ThemedText style={[styles.count, { backgroundColor: theme.tint, color: theme.onTint }]}>{item.count}</ThemedText>
      )}
    </PressScale>
  );
}

const styles = StyleSheet.create({
  dockRow: { flexDirection: 'row' },
  dock: { borderRightWidth: 1, overflow: 'hidden' },
  // Same height and navy underline as the page header beside it, so they read as one bar.
  dockTop: { height: 67, borderBottomWidth: 3, flexDirection: 'row', alignItems: 'center', gap: Spacing.one, paddingHorizontal: 10 },
  dockToggle: { width: 40, height: 40, borderRadius: Radius.small, alignItems: 'center', justifyContent: 'center' },
  dockLogoWrap: { flex: 1, minWidth: 0 },
  dockGroups: { paddingHorizontal: 10, paddingBottom: Spacing.three },
  dockGroupFirst: { marginTop: Spacing.two + Spacing.one },
  dockGroup: { marginTop: Spacing.three },
  dockGroupTitle: { fontSize: 11, letterSpacing: 0.8, fontWeight: 600, paddingHorizontal: 10, marginBottom: 2 },
  dockRule: { height: 1, marginHorizontal: 6, marginBottom: Spacing.two, marginTop: -Spacing.one },
  dockRow_: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    height: 34,
    borderRadius: Radius.small,
    marginVertical: 1,
  },
  dockRowFolded: { justifyContent: 'center', paddingHorizontal: 0 },
  dockActiveBar: { position: 'absolute', left: 0, top: 8, bottom: 8, width: 3, borderRadius: 2 },
  dockLabel: { flex: 1, fontSize: 14, lineHeight: 20 },
  dockCount: {
    minWidth: 20,
    height: 20,
    lineHeight: 20,
    borderRadius: Radius.pill,
    paddingHorizontal: 5,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: 700,
    overflow: 'hidden',
  },
  dockBadge: {
    position: 'absolute',
    top: -7,
    right: -10,
    minWidth: 16,
    height: 16,
    lineHeight: 16,
    borderRadius: 4,
    paddingHorizontal: 3,
    textAlign: 'center',
    fontSize: 10,
    fontWeight: 700,
    overflow: 'hidden',
  },
  dockFooter: { borderTopWidth: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', paddingHorizontal: 10, paddingVertical: Spacing.two },
  dockFooterItem: { flexDirection: 'row', alignItems: 'center' },
  dockFooterLink: { paddingHorizontal: 4, paddingVertical: 2, borderRadius: 4 },
  dockFooterText: { fontSize: 12 },
  quote: { borderTopWidth: 1, marginTop: Spacing.two, paddingTop: Spacing.three, paddingHorizontal: Spacing.three },
  fill: { flex: 1 },
  backdrop: { backgroundColor: 'rgba(31, 42, 68, 0.32)' },
  panel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRightWidth: StyleSheet.hairlineWidth,
    boxShadow: FloatingShadow,
    overflow: 'hidden',
  },
  panelTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.two,
    height: 56,
  },
  menuButton: {
    width: 40,
    height: 40,
    borderRadius: Radius.small,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoButton: { paddingHorizontal: Spacing.one, paddingVertical: Spacing.one, borderRadius: Radius.small },
  glyph: { width: 20, height: 14, justifyContent: 'space-between' },
  bar: { height: 2, width: 20, borderRadius: 1 },
  who: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + Spacing.one,
    marginHorizontal: Spacing.three,
    marginTop: Spacing.one,
    marginBottom: Spacing.two,
    padding: Spacing.two + Spacing.one,
    borderRadius: Radius.card,
  },
  whoText: { flex: 1 },
  groups: { paddingHorizontal: Spacing.two },
  group: { marginTop: Spacing.three },
  groupTitle: { fontSize: 12, letterSpacing: 0.8, fontWeight: 600, paddingHorizontal: Spacing.three, marginBottom: Spacing.one },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    height: 44,
    borderRadius: Radius.input,
    overflow: 'hidden',
  },
  activeBar: { position: 'absolute', left: 0, top: 10, bottom: 10, width: 3, borderRadius: 2 },
  rowLabel: { flex: 1, fontSize: 15 },
  rowLabelActive: { fontWeight: 600 },
  count: {
    minWidth: 22,
    height: 22,
    lineHeight: 22,
    borderRadius: Radius.small,
    paddingHorizontal: 6,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: 700,
    overflow: 'hidden',
  },
});
