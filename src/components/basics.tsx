import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import Animated from 'react-native-reanimated';

import { Box, BoxGrid } from '@/components/controls';
import { Chevron, FadeInSoft, FadeOutSoft, PressScale, SlidingHighlight, useFrames } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BorderWidth, CardShadow, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Scrollable page with consistent padding. `wide` gives calendars more room on a computer; `narrow` suits a sign-in form. */
export function Screen({ children, wide, narrow }: { children: ReactNode; wide?: boolean; narrow?: boolean }) {
  return (
    <ThemedView type="page" role="main" style={styles.fill}>
      <ScrollView
        contentContainerStyle={[styles.content, wide && styles.contentWide, narrow && styles.contentNarrow]}
        contentInsetAdjustmentBehavior="automatic">
        {children}
      </ScrollView>
    </ThemedView>
  );
}

export function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <ThemedText role="heading" aria-level={2} themeColor="tint" style={styles.sectionTitle}>
          {title}
        </ThemedText>
        {hint && hint.length <= 90 && (
          <ThemedText type="small" themeColor="textSecondary">
            {hint}
          </ThemedText>
        )}
      </View>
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
  const fill = variant === 'danger' ? theme.danger : theme.tint;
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
              borderColor: theme.link,
            }
          : {
              backgroundColor: variant === 'danger' ? fill : hovered || pressed ? theme.tintHover : theme.tint,
              borderColor: fill,
              opacity: variant === 'danger' && (hovered || pressed) ? 0.9 : 1,
            },
        disabled && { opacity: 0.5 },
      ]}>
      <ThemedText style={[styles.buttonText, { color: secondary ? theme.link : theme.onTint }]}>{title}</ThemedText>
    </PressScale>
  );
}

/** Page heading with an optional line under it. */
export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={styles.header}>
      <ThemedText role="heading" aria-level={1} themeColor="tint" style={styles.headerTitle}>
        {title}
      </ThemedText>
      {subtitle && <ThemedText themeColor="textSecondary">{subtitle}</ThemedText>}
    </View>
  );
}

/**
 * One figure in a StatRow, e.g. "2  Waiting for review". A square colour bar
 * on the left matches the calendar colour. Figures wrap rather than cut off,
 * so money and dates are always shown in full.
 */
export function StatTile({ value, label, color }: { value: string | number; label: string; color?: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.stat, { borderLeftColor: color ?? theme.link }]}>
      <ThemedText style={styles.statValue}>{value}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
    </View>
  );
}

/**
 * A boxed "nothing here" message with one line of guidance, so an empty list
 * still looks like a deliberate part of the page.
 */
export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.empty, { borderColor: theme.backgroundSelected, backgroundColor: theme.background }]}>
      <ThemedText type="smallBold" style={styles.emptyTitle}>
        {title}
      </ThemedText>
      {hint && (
        <ThemedText type="small" themeColor="textSecondary">
          {hint}
        </ThemedText>
      )}
    </View>
  );
}

/** A single bordered strip of StatTiles, so the numbers read as one summary instead of separate boxes. */
export function StatRow({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <ThemedView style={[styles.statRow, { borderColor: theme.backgroundSelected, boxShadow: CardShadow }]}>{children}</ThemedView>;
}

/** Page heading on the left, one main action on the right (stacks on a phone). */
export function PageTop({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <View style={styles.pageTop}>
      <View style={styles.pageTopText}>
        <PageHeader title={title} subtitle={subtitle} />
      </View>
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
        style={[styles.tabSelected, { backgroundColor: theme.background }]}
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
        <ThemedText type="smallBold" style={styles.boxTitle}>
          {title}
        </ThemedText>
        {right}
      </View>
      {detail && (
        <ThemedText type="small" themeColor="textSecondary">
          {detail}
        </ThemedText>
      )}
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

const STATUS_LABEL: Record<string, string> = {
  open: 'Open',
  pending: 'Waiting for review',
  approved: 'Approved',
  denied: 'Denied',
  confirmed: 'Booked',
  cancelled: 'Cancelled',
};

export function StatusPill({ status }: { status: string }) {
  return (
    <ThemedText type="smallBold" style={[styles.pill, { backgroundColor: pillColor(status) }]}>
      {STATUS_LABEL[status] ?? status}
    </ThemedText>
  );
}

function pillColor(status: string) {
  switch (status) {
    case 'open':
      return 'rgba(124, 130, 240, 0.25)';
    case 'pending':
      return 'rgba(240, 170, 40, 0.25)';
    case 'approved':
      return 'rgba(155, 125, 255, 0.25)';
    case 'confirmed':
      return 'rgba(46, 184, 104, 0.25)';
    case 'denied':
    case 'cancelled':
      return 'rgba(255, 107, 125, 0.22)';
    default:
      return 'rgba(255, 255, 255, 0.1)';
  }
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
  return `${date} at ${time}`;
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
  /** Like the headings on mibeachclub.com: bold, uppercase, spaced out, in club navy. */
  headerTitle: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: 800,
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  stat: {
    flexGrow: 1,
    flexBasis: 130,
    gap: Spacing.half,
    borderLeftWidth: 4,
    paddingLeft: Spacing.two + Spacing.one,
  },
  statValue: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: 800,
    letterSpacing: -0.6,
  },
  empty: {
    borderWidth: BorderWidth,
    borderStyle: 'dashed',
    borderRadius: Radius.card,
    paddingVertical: Spacing.four,
    paddingHorizontal: Spacing.four,
    gap: Spacing.one,
  },
  emptyTitle: { fontSize: 16, lineHeight: 22 },
  statRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.three,
    borderWidth: BorderWidth,
    borderRadius: Radius.card,
    paddingVertical: Spacing.three + Spacing.one,
    paddingHorizontal: Spacing.four,
  },
  pageTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  pageTopText: { flexGrow: 1, flexShrink: 1, flexBasis: 260 },
  pageTopAction: { flexGrow: 0, minWidth: 200 },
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
    boxShadow: '0px 1px 4px rgba(31, 42, 68, 0.14)',
  },
  tabText: { fontSize: 15, lineHeight: 20, fontWeight: 500 },
  tabTextSelected: { fontWeight: 700 },
  tabCount: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: 700,
    minWidth: 20,
    textAlign: 'center',
    paddingHorizontal: 6,
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  boxTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  boxTitle: { flex: 1, fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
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
  sectionTitle: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: 800,
    letterSpacing: -0.6,
  },
  card: {
    borderWidth: BorderWidth,
    padding: Spacing.four,
    borderRadius: Radius.card,
    gap: Spacing.two,
  },
  button: {
    minHeight: 48,
    paddingVertical: Spacing.three - Spacing.one,
    paddingHorizontal: Spacing.four,
    borderRadius: Radius.button,
    borderWidth: BorderWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontWeight: 700, fontSize: 16, lineHeight: 20, letterSpacing: -0.2 },
  pill: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.two + Spacing.one,
    paddingVertical: Spacing.half,
    borderRadius: Radius.small,
    overflow: 'hidden',
    color: '#1F2A44',
  },
});
