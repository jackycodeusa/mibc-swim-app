import { useCallback, useImperativeHandle, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import Animated from 'react-native-reanimated';

import { Box, BoxGrid } from '@/components/controls';
import { useDisplayFont } from '@/components/display-font';
import { Chevron, FadeInSoft, FadeOutSoft, PressScale, SlidingHighlight, useFrames } from '@/components/motion';
import { RevealContext, type ViewRef } from '@/components/reveal';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BorderWidth, CardShadow, MaxContentWidth, Radius, Spacing, Type, type StatusKey } from '@/constants/theme';
import { useStatusColors, useTheme } from '@/hooks/use-theme';

/** Scrollable page with consistent padding. `wide` gives calendars more room on a computer; `narrow` suits a sign-in form. */
export function Screen({
  children,
  wide,
  narrow,
  scrollRef,
}: {
  children: ReactNode;
  wide?: boolean;
  narrow?: boolean;
  /** For a page that opens scrolled to one part. */
  scrollRef?: Ref<ComponentRef<typeof ScrollView>>;
}) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const content = useRef<ViewRef>(null);
  useImperativeHandle(scrollRef, () => scroll.current!, []);
  const reveal = useCallback((view: ViewRef | null) => {
    if (!view || !content.current) return;
    view.measureLayout(content.current, (_x, y) => scroll.current?.scrollTo({ y: Math.max(0, y - Spacing.two), animated: true }));
  }, []);
  return (
    <ThemedView type="page" role="main" style={styles.fill}>
      <ScrollView
        ref={scroll}
        innerViewRef={content}
        contentContainerStyle={[styles.content, wide && styles.contentWide, narrow && styles.contentNarrow]}
        contentInsetAdjustmentBehavior="automatic"
        // iPhone: scroll the field being typed in above the keyboard, and let one tap press a button while it's open.
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled">
        <RevealContext value={reveal}>{children}</RevealContext>
      </ScrollView>
    </ThemedView>
  );
}

/**
 * A block of a page with an optional heading. Leave `title` out when the top
 * bar already names the page, so the same words don't show twice.
 */
export function Section({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      {(title || hint) && (
        <View style={styles.sectionHead}>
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
      {children}
    </View>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return (
    <ThemedView style={[styles.card, { borderColor: useTheme().backgroundSelected, boxShadow: CardShadow }]}>
      {children}
    </ThemedView>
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
  const secondary = variant === 'secondary';
  const fill = variant === 'danger' ? theme.dangerFill : theme.tint;
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.button,
        secondary
          ? {
              backgroundColor: hovered || pressed ? theme.tintSoft : 'transparent',
              borderColor: theme.inputBorder,
            }
          : {
              backgroundColor: variant === 'danger' ? fill : hovered || pressed ? theme.tintHover : theme.tint,
              borderColor: fill,
              opacity: variant === 'danger' && (hovered || pressed) ? 0.9 : 1,
            },
        disabled && { backgroundColor: theme.backgroundElement, borderColor: theme.backgroundSelected, opacity: 1 },
      ]}>
      <ThemedText style={[styles.buttonText, { color: disabled ? theme.textTertiary : secondary ? theme.link : theme.onTint }]}>
        {title}
      </ThemedText>
    </PressScale>
  );
}

/** "Good morning, Pat", by the time of day on this device. */
export function greeting(name: string | undefined) {
  const h = new Date().getHours();
  const part = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  return name ? `${part}, ${name}` : part;
}

/** Page heading with an optional line under it. `display` sets it in the club serif (home greetings only). */
export function PageHeader({ title, subtitle, display }: { title: string; subtitle?: string; display?: boolean }) {
  const serif = useDisplayFont();
  return (
    <View style={styles.header}>
      <ThemedText
        role="heading"
        aria-level={1}
        themeColor="text"
        style={display ? [styles.displayTitle, serif] : styles.headerTitle}>
        {title}
      </ThemedText>
      {subtitle && <ThemedText themeColor="textSecondary">{subtitle}</ThemedText>}
    </View>
  );
}

/**
 * One figure in a StatRow: a small label above the value, e.g. "Waiting for
 * review / 2". Figures wrap rather than cut off, so money and dates are
 * always shown in full.
 */
export function StatTile({
  value,
  label,
  onPress,
}: {
  value: string | number;
  label: string;
  /** Opens the page behind the figure. The label then shows a small arrow. */
  onPress?: () => void;
}) {
  const theme = useTheme();
  // On a phone each figure is one row, label left and value right, so three figures never wrap into two plus an orphan.
  const phone = useWindowDimensions().width < 600;
  const body = (
    <>
      <View style={styles.statLabelRow}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.statLabel}>
          {label}
          {onPress ? '\u00a0›' : ''}
        </ThemedText>
      </View>
      {value === '…' ? (
        // Still loading: a quiet placeholder the size of a figure, not a row of dots.
        <View accessibilityLabel="Loading" style={[styles.statLoading, { backgroundColor: theme.backgroundElement }]} />
      ) : (
        <ThemedText style={[styles.statValue, phone && styles.statValuePhone]}>{value}</ThemedText>
      )}
    </>
  );
  const shape = phone ? styles.statPhone : styles.stat;
  if (!onPress) return <View style={shape}>{body}</View>;
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      onPress={onPress}
      scaleTo={0.98}
      containerStyle={phone ? undefined : styles.statCell}
      style={({ hovered }) => [phone ? [styles.statPhone, styles.statPhoneTap] : styles.statInner, hovered && { opacity: 0.7 }]}>
      {body}
    </PressScale>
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
    <View style={[styles.empty, { borderColor: theme.backgroundSelected, backgroundColor: theme.background }]}>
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

/** A single bordered strip of StatTiles, so the numbers read as one summary instead of separate boxes. */
export function StatRow({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const phone = useWindowDimensions().width < 600;
  return (
    <ThemedView style={[styles.statRow, phone && styles.statRowPhone, { borderColor: theme.backgroundSelected, boxShadow: CardShadow }]}>
      {children}
    </ThemedView>
  );
}

/** Page heading on the left, one main action on the right (stacks on a phone). */
export function PageTop({
  title,
  subtitle,
  action,
  display,
}: {
  /** Leave out when the top bar already names the page; then only the action shows. */
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  display?: boolean;
}) {
  const phone = useWindowDimensions().width < 600;
  return (
    <View style={styles.pageTop}>
      {/* With no title on a phone, the empty text column would wrap onto its own line and leave a gap above the action. */}
      {(title || !phone) && (
        <View style={styles.pageTopText}>
          {title && <PageHeader title={title} subtitle={subtitle} display={display} />}
        </View>
      )}
      {action && <View style={styles.pageTopAction}>{action}</View>}
    </View>
  );
}

/** Underlined tabs, so a screen shows one area at a time. */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const theme = useTheme();
  const { frames, onLayoutAt } = useFrames(tabs.length);
  const index = tabs.findIndex((t) => t.value === value);
  return (
    <View style={[styles.tabs, { backgroundColor: theme.backgroundElement }]} accessibilityRole="tablist">
      <SlidingHighlight
        frames={frames}
        index={index}
        style={[styles.tabSelected, { backgroundColor: theme.raised }]}
      />
      {tabs.map((t, i) => {
        const selected = t.value === value;
        return (
          <View key={t.value} onLayout={onLayoutAt(i)}>
            <PressScale
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              aria-selected={selected}
              onPress={() => onChange(t.value)}
              style={styles.tab}>
              <ThemedText
                style={[styles.tabText, selected && styles.tabTextSelected]}
                themeColor={selected ? 'text' : 'textSecondary'}>
                {t.label}
              </ThemedText>
              {!!t.count && (
                <ThemedText style={[styles.tabCount, { backgroundColor: theme.tint, color: theme.onTint }]}>
                  {t.count}
                </ThemedText>
              )}
            </PressScale>
          </View>
        );
      })}
    </View>
  );
}

/** A grid of same-size boxes; each child is a ListRow. The app's standard way to show people, lessons and records. */
export function List({
  children,
  empty,
  emptyHint,
  min = 260,
}: {
  children?: ReactNode;
  empty?: string;
  /** One line of guidance under the empty message. */
  emptyHint?: string;
  min?: number;
}) {
  const items = Array.isArray(children) ? children.flat().filter(Boolean) : children ? [children] : [];
  if (items.length === 0) {
    return empty ? <EmptyState title={empty} hint={emptyHint} /> : null;
  }
  return <BoxGrid min={min}>{items}</BoxGrid>;
}

/** One box in a List: title with a status or switch on the right, details underneath, then any buttons. */
export function ListRow({
  title,
  detail,
  right,
  children,
}: {
  title: string;
  detail?: string;
  right?: ReactNode;
  children?: ReactNode;
  /** Kept for older callers; boxes don't need it. */
  first?: boolean;
}) {
  return (
    <Box>
      <View style={styles.boxTop}>
        <View style={styles.boxText}>
          <ThemedText style={Type.cardTitle}>{title}</ThemedText>
          {detail && (
            <ThemedText type="small" themeColor="textSecondary">
              {detail}
            </ThemedText>
          )}
        </View>
        {right}
      </View>
      {children && (
        <>
          <View style={{ flex: 1 }} />
          {children}
        </>
      )}
    </Box>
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
    gap: Spacing.five - Spacing.one,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  contentWide: { maxWidth: 1100 },
  contentNarrow: { maxWidth: 440, paddingTop: Spacing.five },
  header: { gap: Spacing.one },
  /** Sentence case, semibold, in club navy. */
  headerTitle: { ...Type.h1 },
  displayTitle: { ...Type.display },
  stat: {
    flexGrow: 1,
    flexBasis: 140,
    gap: Spacing.one,
    minWidth: 0,
  },
  statCell: { flexGrow: 1, flexBasis: 140, minWidth: 0 },
  statInner: { gap: Spacing.one },
  statPhoneTap: { minHeight: 44 },
  statPhone: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    minHeight: 30,
  },
  statLabelRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexShrink: 1 },
  statLabel: { flexShrink: 1 },
  statValue: { ...Type.stat, fontVariant: ['tabular-nums'] },
  statValuePhone: { fontSize: 20, lineHeight: 26, textAlign: 'right' },
  statLoading: { width: 56, height: 20, borderRadius: 4, marginVertical: 5 },
  empty: {
    borderWidth: BorderWidth,
    borderRadius: Radius.card,
    paddingVertical: Spacing.four + Spacing.two,
    paddingHorizontal: Spacing.four,
    gap: Spacing.one,
    alignItems: 'center',
  },
  emptyTitle: { fontSize: 15, lineHeight: 22, fontWeight: 500, textAlign: 'center' },
  emptyAction: { marginTop: Spacing.two + Spacing.one },
  emptyHint: { textAlign: 'center', maxWidth: 420 },
  statRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: Spacing.three,
    columnGap: Spacing.four,
    borderWidth: BorderWidth,
    borderRadius: Radius.card,
    paddingVertical: Spacing.three + Spacing.one,
    paddingHorizontal: Spacing.four,
  },
  statRowPhone: { flexDirection: 'column', flexWrap: 'nowrap', rowGap: Spacing.two, paddingVertical: Spacing.three, paddingHorizontal: Spacing.three },
  pageTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  pageTopText: { flexGrow: 1, flexShrink: 1, flexBasis: 260 },
  pageTopAction: { flexGrow: 0, minWidth: 180 },
  tabs: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    padding: 3,
    borderRadius: Radius.pill,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three + Spacing.half,
    borderRadius: Radius.pill,
  },
  disclosure: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    alignSelf: 'flex-start',
    minHeight: 44,
  },
  tabSelected: {
    borderRadius: Radius.pill,
    boxShadow: '0px 1px 2px rgba(16, 24, 40, 0.1)',
  },
  tabText: { fontSize: 15, lineHeight: 20, fontWeight: 500 },
  tabTextSelected: { fontWeight: 600 },
  tabCount: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: 600,
    minWidth: 20,
    textAlign: 'center',
    paddingHorizontal: 6,
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  boxTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  boxText: { flex: 1, minWidth: 0, gap: Spacing.half },
  row: {
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.four,
    gap: Spacing.two + Spacing.one,
  },
  rowMain: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.three,
  },
  rowText: { flexGrow: 1, flexShrink: 1, flexBasis: 220, gap: Spacing.half },
  section: { gap: Spacing.three },
  sectionHead: { gap: Spacing.half },
  sectionTitle: { ...Type.h2 },
  card: {
    borderWidth: BorderWidth,
    padding: Spacing.four,
    borderRadius: Radius.card,
    gap: Spacing.two,
  },
  button: {
    minHeight: 44,
    paddingVertical: Spacing.three - Spacing.one,
    paddingHorizontal: Spacing.four,
    borderRadius: Radius.button,
    borderWidth: BorderWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { textAlign: 'center', fontWeight: 600, fontSize: 15, lineHeight: 20, letterSpacing: -0.1 },
  pill: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    borderRadius: Radius.pill,
    overflow: 'hidden',
    ...Type.badge,
  },
});
