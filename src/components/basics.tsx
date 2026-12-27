import { Children, createContext, useCallback, useContext, useImperativeHandle, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { Platform, ScrollView, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';

import { ScrollContext } from '@/components/grow';
import { useHeaderHeight } from 'expo-router/react-navigation';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BoxGrid } from '@/components/controls';
import { FieldLabelContext } from '@/components/field-label';
import { AmbientLight } from '@/components/glass';
import { Water } from '@/components/hero';
import { Icon } from '@/components/icons';
import { LiftBox } from '@/components/lift-box';
import { Chevron, FadeInSoft, FadeOutSoft, PressScale } from '@/components/motion';
import { PageBar } from '@/components/page-bar';
import { RevealContext, type ViewRef } from '@/components/reveal';
import { FOLLOW_SIDEBAR, useSidebarInset } from '@/components/sidebar';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BorderWidth, ControlHeight, MaxContentWidth, Radius, Scale, Spacing, Type, type StatusKey } from '@/constants/theme';
import { useControlHeight, useDense } from '@/hooks/use-dense';
import { useShadows, useStatusColors, useTheme } from '@/hooks/use-theme';

/** How far the first box reaches up over a hero. */
const HERO_OVERLAP = Spacing.hero;

/** On a sign-in style page, buttons fill the form's width. Elsewhere on a computer they're as wide as their label. */
const FillButtons = createContext(false);

/**
 * Scrollable page with consistent padding, over the page's ambient light.
 * `wide` gives calendars more room on a computer; `narrow` suits a sign-in
 * form. `hero` runs edge to edge at the top, up behind the glass top bar.
 */
export function Screen({
  children,
  wide,
  narrow,
  form,
  hero,
  overlap,
  scrollRef,
}: {
  children: ReactNode;
  wide?: boolean;
  narrow?: boolean;
  /** A page of settings or questions: room for each Section's name beside its boxes (Section `aside`). */
  form?: boolean;
  /** Full width opening: a Hero, or anything that takes its ink from useHeroColors. */
  hero?: ReactNode;
  /** Pulls the first box up over the hero's bottom edge. Only for a first child that is a box, not text. */
  overlap?: boolean;
  /** For a page that opens scrolled to one part. */
  scrollRef?: Ref<ComponentRef<typeof ScrollView>>;
}) {
  const dense = useDense();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  // On the web the top bar is glass laid over the page, so the page starts below it.
  const paddingLeft = useSidebarInset();
  const docked = paddingLeft > 0;
  // Beside the docked sidebar there is no top bar, only a PageBar on the page.
  const underHeader = Platform.OS === 'web' && !docked ? headerHeight : 0;
  // With no top bar at all (signing in), a hero runs up behind the clock too.
  const underClock = hero && !headerHeight ? insets.top : 0;
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const content = useRef<ViewRef>(null);
  useImperativeHandle(scrollRef, () => scroll.current!, []);
  // Long lists add their next boxes while the page scrolls.
  const [scrolled] = useState(() => new Set<() => void>());
  const onScrolled = useCallback(
    (listener: () => void) => {
      scrolled.add(listener);
      return () => void scrolled.delete(listener);
    },
    [scrolled],
  );
  const reveal = useCallback(
    (view: ViewRef | null) => {
      if (!view || !content.current) return;
      view.measureLayout(content.current, (_x, y) =>
        scroll.current?.scrollTo({ y: Math.max(0, y - underHeader - Spacing.two), animated: true }),
      );
    },
    [underHeader],
  );
  return (
    <ThemedView type="page" role="main" style={styles.fill}>
      <AmbientLight />
      <ScrollView
        ref={scroll}
        innerViewRef={content}
        onScroll={() => scrolled.forEach((listener) => listener())}
        scrollEventThrottle={100}
        // Web: tabbing to something keeps it out from under the glass top bar.
        style={{ scrollPaddingTop: underHeader + Spacing.two } as ViewStyle}
        contentInsetAdjustmentBehavior={underClock ? 'never' : 'automatic'}
        // iPhone: scroll the field being typed in above the keyboard, and let one tap press a button while it's open.
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled">
        {hero && (
          <View style={{ paddingTop: underHeader + underClock, paddingBottom: overlap ? HERO_OVERLAP + Spacing.three : Spacing.three }}>
            <Water />
            <View style={[FOLLOW_SIDEBAR, { paddingLeft }]}>
              {docked && <PageBar onHero />}
              {hero}
            </View>
          </View>
        )}
        <View style={[FOLLOW_SIDEBAR, { paddingLeft }]}>
        {docked && !hero && <PageBar onHero={false} />}
        <View
          style={[
            styles.content,
            wide && styles.contentWide,
            !narrow && dense && styles.contentDocked,
            wide && docked && styles.contentWideDocked,
            narrow && styles.contentNarrow,
            form && styles.contentForm,
            form && !docked && styles.contentCentered,
            !hero && { marginTop: underHeader },
            !!hero && overlap && styles.contentOverlap,
          ]}>
          <RevealContext value={reveal}>
            <ScrollContext value={onScrolled}>
              <FillButtons value={!!narrow}>{children}</FillButtons>
            </ScrollContext>
          </RevealContext>
        </View>
        </View>
      </ScrollView>
    </ThemedView>
  );
}

/**
 * A block of a page with an optional heading. Leave `title` out when the top
 * bar already names the page, so the same words don't show twice.
 */
export function Section({
  title,
  hint,
  aside,
  children,
}: {
  title?: string;
  hint?: string;
  /** On a computer, the heading sits in its own column to the left. For a Screen with `form`. */
  aside?: boolean;
  children: ReactNode;
}) {
  const beside = useDense() && !!aside;
  const untitled = !title && !hint;
  return (
    <View style={[styles.section, beside && styles.sectionBeside]}>
      {(title || hint) && (
        <View style={[styles.sectionHead, beside && styles.sectionHeadBeside]}>
          {title && (
            <ThemedText role="heading" aria-level={2} style={styles.sectionTitle}>
              {title}
            </ThemedText>
          )}
          {hint && (
            <ThemedText type="small" themeColor="textSecondary">
              {hint}
            </ThemedText>
          )}
        </View>
      )}
      <FieldLabelContext value={{ label: title }}>
        {aside ? <View style={[styles.sectionBody, beside && styles.sectionBodyBeside, beside && untitled && styles.sectionBodyAlone]}>{children}</View> : children}
      </FieldLabelContext>
    </View>
  );
}

export function Card({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const shadows = useShadows();
  return (
    <View style={[styles.card, { backgroundColor: theme.glass, borderColor: theme.glassBorder, boxShadow: shadows.box }]}>
      {children}
    </View>
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  /** A fuller name for screen readers when several buttons share a title. Start it with the title. */
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  const height = useControlHeight();
  const fills = useContext(FillButtons);
  const secondary = variant === 'secondary';
  const fill = variant === 'danger' ? theme.dangerFill : theme.tint;
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      disabled={disabled}
      feel={!secondary}
      containerStyle={height < ControlHeight.touch && !fills ? styles.buttonHug : undefined}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.button,
        { minHeight: height },
        height < ControlHeight.touch && styles.buttonDense,
        secondary
          ? {
              backgroundColor: hovered || pressed ? theme.backgroundElement : theme.background,
              borderColor: theme.controlBorder,
            }
          : {
              backgroundColor: variant === 'danger' ? fill : hovered || pressed ? theme.tintHover : theme.tint,
              borderColor: fill,
              opacity: variant === 'danger' && (hovered || pressed) ? 0.9 : 1,
            },
        disabled && { backgroundColor: theme.backgroundElement, borderColor: theme.backgroundSelected, opacity: 1 },
      ]}>
      <ThemedText
        style={[
          styles.buttonText,
          height < ControlHeight.touch && styles.buttonTextDense,
          { color: disabled ? theme.textTertiary : secondary ? theme.text : theme.onTint },
        ]}>
        {title}
      </ThemedText>
    </PressScale>
  );
}

/** Buttons side by side at their own width, instead of stretched across the page. */
export function ButtonRow({ children }: { children: ReactNode }) {
  return <View style={styles.buttonRow}>{children}</View>;
}

/** Page heading with an optional line under it. Level 2: the top bar already has the page's level 1. */
export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={styles.header}>
      <ThemedText role="heading" aria-level={2} style={Type.h1}>
        {title}
      </ThemedText>
      {subtitle && <ThemedText themeColor="textSecondary">{subtitle}</ThemedText>}
    </View>
  );
}

/**
 * One figure in its own small box: a big value over a quiet label, e.g. "2 /
 * Waiting for review". Figures wrap rather than cut off, so money and dates are
 * always shown in full.
 */
export function StatTile({
  value,
  label,
  tone,
  onPress,
}: {
  value: string | number;
  label: string;
  /** Adds a small dot in a lesson status colour, the same one the calendar uses for those lessons. */
  tone?: StatusKey;
  /** Opens the page behind the figure. The value then shows a small arrow. */
  onPress?: () => void;
}) {
  const theme = useTheme();
  const status = useStatusColors();
  const color = status[tone ?? 'open'];
  const phone = useWindowDimensions().width < 600;
  return (
    <LiftBox
      onPress={onPress}
      // On a phone three counts share a line; amounts of money need the room of two.
      containerStyle={!phone ? styles.stat : typeof value === 'number' || value === '…' ? styles.statPhone : styles.statPhoneWide}
      style={styles.statBox}>
      {value === '…' ? (
        // Still loading: a quiet placeholder the size of a figure, not a row of dots.
        <View role="img" aria-label="Loading" style={[styles.statLoading, { backgroundColor: theme.backgroundElement }]} />
      ) : (
        <View style={styles.statValueRow}>
          <ThemedText style={styles.statValue}>{value}</ThemedText>
          {onPress && <Icon name="chevron-right" size={16} color={theme.textSecondary} />}
        </View>
      )}
      <View style={styles.statLabelRow}>
        {tone && !phone && <View style={[styles.statDot, { backgroundColor: color.bar }]} />}
        <ThemedText type="small" themeColor="textSecondary" style={styles.statLabel}>
          {label}
        </ThemedText>
      </View>
    </LiftBox>
  );
}

/**
 * A boxed "nothing here" message with one line of guidance, so an empty list
 * still looks like a deliberate part of the page. `action` adds a button for
 * the obvious next step, so an empty page is never a dead end.
 */
export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: { label: string; onPress: () => void };
}) {
  const theme = useTheme();
  return (
    <View style={[styles.empty, { borderColor: theme.glassBorder, backgroundColor: theme.glass }]}>
      <ThemedText style={styles.emptyTitle}>
        {title}
      </ThemedText>
      {hint && (
        <ThemedText type="small" themeColor="textSecondary" style={styles.emptyHint}>
          {hint}
        </ThemedText>
      )}
      {action && (
        <View style={styles.emptyAction}>
          <Button title={action.label} variant="secondary" onPress={action.onPress} />
        </View>
      )}
    </View>
  );
}

/** StatTiles side by side as separate small boxes; two to a line on a phone. */
export function StatRow({ children }: { children: ReactNode }) {
  return <View style={styles.statRow}>{children}</View>;
}

/** Page heading on the left, one main action on the right (stacks on a phone). */
export function PageTop({
  title,
  subtitle,
  action,
}: {
  /** Leave out when the top bar already names the page; then only the action shows. */
  title?: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  const phone = useWindowDimensions().width < 600;
  return (
    <View style={styles.pageTop}>
      {/* With no title on a phone, the empty text column would wrap onto its own line and leave a gap above the action. */}
      {(title || !phone) && (
        <View style={styles.pageTopText}>
          {title && <PageHeader title={title} subtitle={subtitle} />}
        </View>
      )}
      {action && <View style={styles.pageTopAction}>{action}</View>}
    </View>
  );
}

/** Short records as separate small boxes. Children are ListRows. For records with several facts, use RecordBoxes. */
export function List({
  children,
  empty,
  emptyHint,
  onMore,
}: {
  children?: ReactNode;
  empty?: string;
  /** One line of guidance under the empty message. */
  emptyHint?: string;
  /** There's more on the server: called when the end is near. */
  onMore?: () => void;
}) {
  const items = Children.toArray(children);
  if (items.length === 0) {
    return empty ? <EmptyState title={empty} hint={emptyHint} /> : null;
  }
  return (
    <BoxGrid min={240} label="" onMore={onMore}>
      {items}
    </BoxGrid>
  );
}

/** One box of a List: title and details, with a status or a button underneath. */
export function ListRow({ title, detail, right }: { title: string; detail?: string; right?: ReactNode }) {
  return (
    <LiftBox containerStyle={styles.listBox}>
      <View style={styles.listText}>
        <ThemedText style={Type.cardTitle}>{title}</ThemedText>
        {detail && (
          <ThemedText type="small" themeColor="textSecondary">
            {detail}
          </ThemedText>
        )}
      </View>
      {right && <View style={styles.listFoot}>{right}</View>}
    </LiftBox>
  );
}

/** A heading that shows or hides what is under it. Closed by default. */
export function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.section}>
      <PressScale
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        onPress={() => setOpen(!open)}
        style={styles.disclosure}>
        <Chevron open={open} color={theme.textSecondary} />
        <ThemedText type="smallBold" themeColor="textSecondary">
          {title}
        </ThemedText>
      </PressScale>
      {open && (
        <Animated.View entering={FadeInSoft} exiting={FadeOutSoft}>
          {children}
        </Animated.View>
      )}
    </View>
  );
}

/**
 * Stacks Disclosures without the page gap between them. Each closed row is
 * already 44px tall to tap, so the extra gap left a loose ladder of links.
 */
export function DisclosureGroup({ children }: { children: ReactNode }) {
  return <View>{children}</View>;
}

const STATUS_LABEL: Record<string, string> = {
  open: 'Open',
  pending: 'Waiting for review',
  approved: 'Approved',
  denied: 'Denied',
  confirmed: 'Booked',
  cancelled: 'Cancelled',
  done: 'Done',
  passed: 'Time passed',
};

export function StatusPill({ status }: { status: string }) {
  const colors = useStatusColors();
  const c = colors[(status in colors ? status : 'neutral') as StatusKey];
  return (
    <ThemedText style={[styles.pill, { backgroundColor: c.fill, color: c.text }]}>
      {STATUS_LABEL[status] ?? status}
    </ThemedText>
  );
}

/** "Tue, Jan 12 at 4:00 PM" */
export function formatWhen(iso: string) {
  const d = new Date(iso);
  const date = d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const time = d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
  // The time never splits from its AM or PM.
  return `${date} at ${time.replace(/\s/g, '\u00a0')}`;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.five,
    paddingBottom: Spacing.six,
    gap: Spacing.five,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  contentWide: { maxWidth: 1160 },
  /** Beside the docked sidebar, content starts under the page title instead of floating in the middle. */
  contentDocked: { alignSelf: 'flex-start', paddingHorizontal: Spacing.four, paddingTop: Spacing.four },
  /** Fills a computer window to the same right edge as the account menu. */
  contentWideDocked: { maxWidth: 1600 },
  contentNarrow: { maxWidth: 448 },
  contentForm: { maxWidth: 1040, gap: Spacing.hero },
  contentCentered: { alignSelf: 'center' },
  /** Room for the hero's edge to show above the box that overlaps it. */
  contentOverlap: { marginTop: -HERO_OVERLAP, paddingTop: 0 },
  header: { gap: Spacing.one },
  stat: { width: 240 },
  statPhone: { flexGrow: 1, flexBasis: '27%' },
  statPhoneWide: { flexGrow: 1, flexBasis: '45%' },
  statBox: { gap: Spacing.one },
  statLabelRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, flexShrink: 1 },
  statDot: { width: 8, height: 8, borderRadius: 4, marginRight: Spacing.one },
  statLabel: { flexShrink: 1 },
  statValueRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statValue: { flexShrink: 1,  ...Type.stat, fontVariant: ['tabular-nums'] },
  statLoading: { width: 56, height: 24, borderRadius: 4, marginVertical: 6 },
  empty: {
    borderWidth: BorderWidth,
    borderRadius: Radius.card,
    padding: Spacing.four,
    gap: Spacing.one,
    alignItems: 'flex-start',
    width: '100%',
    maxWidth: 448,
  },
  emptyTitle: Type.cardTitle,
  emptyAction: { marginTop: Spacing.three },
  emptyHint: { maxWidth: 560 },
  statRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: Spacing.three },
  pageTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  pageTopText: { flexGrow: 1, flexShrink: 1, flexBasis: 260 },
  pageTopAction: { flexGrow: 0 },
  disclosure: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    alignSelf: 'flex-start',
    minHeight: 48,
  },
  listBox: { flexGrow: 1 },
  listText: { gap: Spacing.one },
  // Badges and buttons line up along the bottom of boxes in the same line.
  listFoot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, marginTop: 'auto' },
  section: { gap: Spacing.three },
  sectionBeside: { flexDirection: 'row', gap: Spacing.hero },
  sectionHead: { gap: Spacing.one },
  sectionHeadBeside: { width: 240 },
  sectionBody: { gap: Spacing.four },
  /** No heading (the save button): still lines up with the fields above. */
  sectionBodyAlone: { marginLeft: 240 + Spacing.hero },
  sectionBodyBeside: { flex: 1, maxWidth: 640 },
  sectionTitle: { ...Type.h2 },
  card: {
    borderWidth: BorderWidth,
    padding: Spacing.four,
    borderRadius: Radius.card,
    gap: Spacing.two,
    width: '100%',
    // Forms and notes read badly stretched across a computer screen.
    maxWidth: 640,
  },
  button: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.four,
    borderRadius: Radius.button,
    borderWidth: BorderWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonHug: { alignItems: 'flex-start' },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  buttonDense: { paddingVertical: Spacing.one, paddingHorizontal: Spacing.three },
  buttonTextDense: { ...Scale.small },
  buttonText: { textAlign: 'center', fontWeight: 500, ...Scale.body },
  pill: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    borderRadius: Radius.pill,
    overflow: 'hidden',
    ...Type.badge,
  },
});
