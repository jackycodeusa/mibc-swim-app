import { router, useGlobalSearchParams, usePathname, type Href } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { BackHandler, Linking, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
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
import { GlassLayer } from '@/components/glass';
import { Icon, type IconName } from '@/components/icons';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { contactMailto } from '@/constants/club';
import { deviceStore } from '@/data/device-store';
import { Motion, Radius, Scale, Spacing, Type } from '@/constants/theme';
import { useScheme } from '@/features/settings/appearance';
import { QuoteRotator } from '@/features/quotes/quote-rotator';
import { useDense } from '@/hooks/use-dense';
import { useShadows, useTheme } from '@/hooks/use-theme';
import { openSection } from '@/features/navigation/go';

/**
 * The app's main navigation. On a computer screen 1024px or wider it is a
 * sidebar that is always showing on the left, like most professional web
 * apps. On phones and narrower windows it is a drawer that slides in from a
 * menu button at the top left. Each role (family, instructor, manager)
 * passes its own groups of sections. The docked sidebar's menu button folds
 * it down to a narrow strip of icons and back, remembered on the device.
 */

export interface NavItem {
  key: string;
  label: string;
  icon: IconName;
  /** A small number badge, e.g. requests waiting. Hidden at 0. */
  count?: number;
  /** A section of the role's home screen (shown with ?section=key). */
  section?: string;
  /** Other sections that show the same page, so this item is highlighted for them too. */
  alsoSections?: string[];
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

const OPEN_MS = Motion.sheet;
const CLOSE_MS = Motion.menu;
const EASE_OUT = Easing.bezier(0.2, 0, 0, 1);
const EASE_IN = Easing.bezier(0.3, 0, 1, 1);
const DOCKED_PANEL = 248;
const RAIL_WIDTH = 56;
/** The strip of page showing around the docked sidebar. */
const PANE_GAP = Spacing.two;
const FOLD_KEY = 'mibc.sidebar.folded';

interface SidebarState {
  docked: boolean;
  /** Docked and folded down to icons. */
  folded: boolean;
  setFolded: (folded: boolean) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
  progress: SharedValue<number>;
  groups: NavGroup[];
}

const SidebarContext = createContext<SidebarState | null>(null);

/**
 * True while the sidebar shows the club logo itself (docked, or the drawer
 * is open), so the page header can leave its own logo out.
 */
export function useSidebarShowsLogo() {
  const ctx = useContext(SidebarContext);
  return !!ctx && (ctx.docked || ctx.open);
}

/**
 * How far a page's contents start from the left, to clear the docked sidebar.
 * The sidebar is a pane of glass floating on the page, so the page's light and
 * its hero run on underneath and around it, and the two read as one surface.
 */
export function useSidebarInset() {
  const ctx = useContext(SidebarContext);
  if (!ctx?.docked) return 0;
  return PANE_GAP + (ctx.folded ? RAIL_WIDTH : DOCKED_PANEL);
}

/** Moves a page's contents along with the sidebar as it folds. */
export const FOLLOW_SIDEBAR = (
  Platform.OS === 'web'
    ? { transitionProperty: 'padding-left, margin-left', transitionDuration: `${Motion.sheet}ms`, transitionTimingFunction: 'cubic-bezier(0.2, 0, 0, 1)' }
    : {}
) as ViewStyle;

/** The menu's items, with their live counts, for pages that also want to point at what's waiting. */
export function useNavItems(): NavItem[] {
  return useContext(SidebarContext)?.groups.flatMap((g) => g.items) ?? [];
}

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

  const setOpen = useCallback(
    (next: boolean) => {
      setOpenState(next);
      if (next) setMounted(true);
      progress.set(withTiming(next ? 1 : 0, { duration: next ? OPEN_MS : CLOSE_MS, easing: next ? EASE_OUT : EASE_IN }));
    },
    [progress],
  );

  // Widening the window docks the sidebar: drop the drawer, so it doesn't spring back open on narrowing.
  const docked = useDense();
  const [wasDocked, setWasDocked] = useState(docked);
  if (docked !== wasDocked) {
    setWasDocked(docked);
    if (docked) setOpenState(false);
  }
  useEffect(() => {
    if (docked) progress.set(0);
  }, [docked, progress]);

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
    () => ({ docked, folded, setFolded, open, setOpen, progress, groups }),
    [docked, folded, setFolded, open, setOpen, progress, groups],
  );

  return (
    <SidebarContext.Provider value={value}>
      <View style={styles.fill}>
        {docked && <DockedPanel home={home} groups={groups} defaultSection={defaultSection} />}
        <View style={styles.fill}>{children}</View>
        {!docked && mounted && <SidebarPanel home={home} groups={groups} defaultSection={defaultSection} />}
      </View>
    </SidebarContext.Provider>
  );
}

/** Three lines that turn into an X. */
function MenuGlyph({ progress, color }: { progress: SharedValue<number>; color: string }) {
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
    <Animated.View style={styles.glyph}>
      <Animated.View style={[styles.bar, { backgroundColor: color }, top]} />
      <Animated.View style={[styles.bar, { backgroundColor: color }, middle]} />
      <Animated.View style={[styles.bar, { backgroundColor: color }, bottom]} />
    </Animated.View>
  );
}

/** The menu button for the top left of each role's home screen. */
export function MenuButton() {
  const ctx = useContext(SidebarContext);
  const theme = useTheme();
  if (!ctx) return null;
  if (ctx.docked) return null; // The sidebar is always showing.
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

/** Which item is showing, and what choosing one does. Shared by the drawer and the docked sidebar. */
function useNav(home: string, groups: NavGroup[], defaultSection: string, close: () => void) {
  const pathname = usePathname();
  const sections = useMemo(
    () =>
      groups.flatMap((g) =>
        g.items.filter((i) => i.section).flatMap((i) => [i.section!, ...(i.alsoSections ?? [])].map((key) => ({ key }))),
      ),
    [groups],
  );
  const section = useSection(defaultSection, sections);

  function isActive(item: NavItem) {
    if (item.section) return pathname === home && (section === item.section || !!item.alsoSections?.includes(section));
    if (item.href && typeof item.href === 'string') return pathname === item.href;
    return false;
  }

  function choose(item: NavItem, delay = 0) {
    close();
    if (item.onPress) return item.onPress();
    if (item.section) {
      openSection(home, item.section, pathname);
      return;
    }
    if (item.href && !isActive(item)) {
      // Let the drawer start sliding away before the next screen opens.
      if (delay) setTimeout(() => router.push(item.href!), delay);
      else router.push(item.href);
    }
  }
  const homeItem = groups.flatMap((g) => g.items).find((i) => i.section === defaultSection);
  const homeLabel = homeItem?.label ?? 'home';
  function goHome(delay?: number) {
    if (homeItem) return choose(homeItem, delay);
    close();
    router.dismissTo({ pathname: home as never, params: { section: defaultSection } });
  }
  return { isActive, choose, goHome, homeLabel };
}

/** The groups of links, then a small line of policy and contact links. */
function NavGroups({
  groups,
  isActive,
  choose,
  folded = false,
}: {
  groups: NavGroup[];
  isActive: (item: NavItem) => boolean;
  choose: (item: NavItem) => void;
  /** Icons only, for the folded docked sidebar. */
  folded?: boolean;
}) {
  const theme = useTheme();
  return (
    <>
      {groups.map((group, g) => (
        <View key={group.title} style={styles.group}>
          {folded ? (
            g > 0 && <View style={[styles.rule, { backgroundColor: theme.backgroundSelected }]} />
          ) : (
            <ThemedText type="small" themeColor="textSecondary" style={styles.groupTitle} numberOfLines={1}>
              {group.title}
            </ThemedText>
          )}
          {group.items.map((item) => (
            <SidebarRow key={item.key} item={item} active={isActive(item)} folded={folded} onPress={() => choose(item)} />
          ))}
        </View>
      ))}
      {!folded && <FooterLinks />}
    </>
  );
}

/** Privacy, Health data, Terms, Accessibility and Contact, small and quiet at the bottom of the menu. */
function FooterLinks() {
  const theme = useTheme();
  const links = [
    { label: 'Privacy', onPress: () => router.push('/privacy' as Href) },
    { label: 'Health data', onPress: () => router.push('/health-data' as Href) },
    { label: 'Terms', onPress: () => router.push('/terms' as Href) },
    { label: 'Accessibility', onPress: () => router.push('/accessibility' as Href) },
    {
      label: 'Contact',
      // On the web, open mailto:/tel: in this tab: Linking would open a blank new tab first.
      onPress: () => {
        const url = contactMailto('MIBC Swim question');
        if (Platform.OS === 'web') window.location.assign(url);
        else Linking.openURL(url);
      },
    },
  ];
  return (
    <View style={[styles.footer, { borderTopColor: theme.backgroundSelected }]}>
      {links.map((l) => (
        <PressScale key={l.label} accessibilityRole="link" onPress={l.onPress} style={styles.footerLink}>
          <ThemedText themeColor="textSecondary" style={styles.footerText}>
            {l.label}
          </ThemedText>
        </PressScale>
      ))}
    </View>
  );
}

const DOCKED_PAD = Spacing.two;

/** The rotating swim or science quote, small and quiet, for the bottom of the menu. */
function SidebarQuote({ width }: { width?: number }) {
  const theme = useTheme();
  return (
    <View style={[styles.quote, width ? { width, flexShrink: 0, marginTop: 'auto', marginHorizontal: -DOCKED_PAD } : null, { borderTopColor: theme.backgroundSelected }]}>
      <QuoteRotator compact align="left" />
    </View>
  );
}

/**
 * The always-showing sidebar on a wide computer screen. Its menu button folds
 * it to a strip of icons and back.
 */
function DockedPanel({ home, groups, defaultSection }: { home: string; groups: NavGroup[]; defaultSection: string }) {
  const { folded, setFolded } = useContext(SidebarContext)!;
  const theme = useTheme();
  const shadows = useShadows();
  const scheme = useScheme();
  const { isActive, choose, goHome, homeLabel } = useNav(home, groups, defaultSection, () => {});
  const fold = useSharedValue(folded ? 1 : 0);
  useEffect(() => {
    fold.set(withTiming(folded ? 1 : 0, { duration: Motion.sheet, easing: EASE_OUT }));
  }, [folded, fold]);
  const box = useAnimatedStyle(() => ({ width: interpolate(fold.get(), [0, 1], [DOCKED_PANEL, RAIL_WIDTH]) }));
  const { height: windowHeight } = useWindowDimensions();
  return (
    <Animated.View style={[styles.docked, { borderColor: theme.glassBorder, boxShadow: shadows.box }, box]}>
      {/* By day the pane is only an outline, like the boxes beside it. */}
      {scheme === 'dark' && <GlassLayer />}
      <View style={[styles.dockedTop, folded && styles.dockedTopFolded, { borderBottomColor: theme.backgroundSelected }]}>
        {/* The club logo goes back to the first page (Overview for families). Folded, only its swirl fits. */}
        <PressScale
          accessibilityRole="button"
          accessibilityLabel={`Go to ${homeLabel}`}
          scaleTo={0.97}
          onPress={() => goHome()}
          style={({ hovered }) => [styles.logoButton, styles.dockedLogo, hovered && { backgroundColor: theme.backgroundElement }]}>
          <ClubLogo height={24} swirl={folded} align="flex-start" />
        </PressScale>
        <PressScale
          accessibilityRole="button"
          accessibilityLabel={folded ? 'Show menu labels' : 'Fold menu to icons'}
          accessibilityState={{ expanded: !folded }}
          aria-expanded={!folded}
          hitSlop={4}
          onPress={() => setFolded(!folded)}
          style={({ hovered }) => [styles.foldButton, hovered && { backgroundColor: theme.backgroundElement }]}>
          <Icon name="panel" color={theme.textSecondary} />
        </PressScale>
      </View>
      <ScrollView
        role="navigation"
        aria-label="Main"
        contentContainerStyle={[styles.dockedScroll, folded && styles.dockedScrollFolded]}
        showsVerticalScrollIndicator={false}>
        <NavGroups groups={groups} isActive={isActive} choose={choose} folded={folded} />
        {/* A swim or science quote: at the bottom of the sidebar, or after the last link when they need the room. */}
        {/* Laid out at the open width at once, so it doesn't squeeze tall while the sidebar unfolds.
            Left out on short windows. */}
        {!folded && windowHeight >= 640 && <SidebarQuote width={DOCKED_PANEL} />}
      </ScrollView>
    </Animated.View>
  );
}

function SidebarPanel({ home, groups, defaultSection }: { home: string; groups: NavGroup[]; defaultSection: string }) {
  const ctx = useContext(SidebarContext)!;
  const { progress, setOpen } = ctx;
  const theme = useTheme();
  const shadows = useShadows();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const width = Math.min(312, Math.round(screenWidth * 0.84));
  const { isActive, choose, goHome, homeLabel } = useNav(home, groups, defaultSection, () => setOpen(false));

  const backdrop = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const panel = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(progress.get(), [0, 1], [-width - 24, 0]) }],
  }));

  const panelRef = useRef<ComponentRef<typeof Animated.View>>(null);
  useFocusTrap(panelRef, ctx.open);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={ctx.open ? 'auto' : 'none'}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: theme.scrim }, backdrop]}>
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
          { width, borderColor: theme.glassBorder, boxShadow: shadows.floating, paddingTop: insets.top },
          panel,
        ]}>
        <GlassLayer />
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

        <ScrollView
          role="navigation"
          aria-label="Main"
          contentContainerStyle={[styles.groups, { paddingBottom: insets.bottom + Spacing.four }]}>
          <NavGroups groups={groups} isActive={isActive} choose={(item) => choose(item, 120)} />
          {ctx.open && <SidebarQuote />}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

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

function SidebarRow({
  item,
  active,
  folded = false,
  onPress,
}: {
  item: NavItem;
  active: boolean;
  folded?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const dense = useDense();
  const color = active ? theme.link : theme.text;
  return (
    <PressScale
      accessibilityRole={item.onPress ? 'button' : 'link'}
      accessibilityLabel={folded ? `${item.label}${item.count ? `, ${item.count}` : ''}` : undefined}
      accessibilityState={{ selected: active }}
      aria-current={active ? 'page' : undefined}
      onPress={onPress}
      style={({ pressed, hovered }) => [
        styles.row,
        dense && styles.rowDense,
        folded && styles.rowFolded,
        (hovered || pressed) && { backgroundColor: theme.backgroundElement },
        active && { backgroundColor: theme.tintSoft },
      ]}>
      <View>
        <Icon name={item.icon} color={active ? theme.link : theme.textSecondary} />
        {folded && !!item.count && (
          <ThemedText style={[styles.badge, { backgroundColor: theme.tint, color: theme.onTint }]}>
            {item.count > 9 ? '9+' : item.count}
          </ThemedText>
        )}
      </View>
      {!folded && (
        <>
          <ThemedText style={[styles.rowLabel, { color }, active && styles.rowLabelActive]} numberOfLines={1}>
            {item.label}
          </ThemedText>
          {!!item.count && (
            <ThemedText style={[styles.count, { color: active ? theme.link : theme.textSecondary }]}>{item.count}</ThemedText>
          )}
        </>
      )}
    </PressScale>
  );
}

const styles = StyleSheet.create({
  // Room for the longest quote, so the divider above it stays put as quotes change.
  quote: { borderTopWidth: 1, justifyContent: 'center', paddingTop: Spacing.three, paddingBottom: Spacing.three, paddingHorizontal: Spacing.three },
  fill: { flex: 1 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.two, borderTopWidth: 1, marginTop: Spacing.three, paddingTop: Spacing.two, paddingHorizontal: Spacing.one },
  footerLink: { paddingHorizontal: Spacing.one, minHeight: 24, justifyContent: 'center' },
  footerText: { ...Scale.caption },
  docked: { position: 'absolute', top: PANE_GAP, bottom: PANE_GAP, left: PANE_GAP, zIndex: 1, borderWidth: 1, borderRadius: Radius.card, overflow: 'hidden' },
  dockedTop: { height: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.one, paddingLeft: Spacing.three, paddingRight: Spacing.two, borderBottomWidth: 1 },
  dockedTopFolded: { height: 88, flexDirection: 'column', justifyContent: 'center', paddingLeft: 0, paddingRight: 0 },
  dockedLogo: { flexShrink: 1, minWidth: 0 },
  panel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRightWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  panelTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.two,
    height: 64,
  },
  menuButton: {
    width: 40,
    height: 40,
    borderRadius: Radius.small,
    alignItems: 'center',
    justifyContent: 'center',
  },
  foldButton: { width: 32, height: 32, borderRadius: Radius.small, alignItems: 'center', justifyContent: 'center' },
  logoButton: { paddingHorizontal: Spacing.one, paddingVertical: Spacing.one, borderRadius: Radius.small },
  glyph: { width: 20, height: 14, justifyContent: 'space-between' },
  bar: { height: 2, width: 20, borderRadius: 1 },
  dockedScroll: { flexGrow: 1, paddingHorizontal: DOCKED_PAD },
  dockedScrollFolded: { paddingHorizontal: Spacing.two },
  rule: { height: 1, marginHorizontal: Spacing.one, marginBottom: Spacing.two },
  groups: { paddingHorizontal: Spacing.two },
  group: { marginTop: Spacing.three },
  groupTitle: { ...Type.label, paddingHorizontal: Spacing.two, marginBottom: Spacing.one },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.two,
    minHeight: 48,
    borderRadius: Radius.small,
    overflow: 'hidden',
  },
  rowDense: { minHeight: 32 },
  rowFolded: { justifyContent: 'center', paddingHorizontal: 0, overflow: 'visible' },
  badge: {
    position: 'absolute',
    top: -7,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 4,
    paddingHorizontal: Spacing.one,
    textAlign: 'center',
    ...Scale.caption,
    fontWeight: 700,
    overflow: 'hidden',
  },
  rowLabel: { flex: 1, ...Scale.small, fontWeight: 500 },
  rowLabelActive: { fontWeight: 600 },
  count: {
    ...Scale.caption,
    lineHeight: 20,
    fontWeight: 600,
    fontVariant: ['tabular-nums'],
  },
});
