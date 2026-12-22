import { Children, createContext, useContext, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import Animated from 'react-native-reanimated';

import { Icon } from '@/components/icons';
import { Chevron, FadeInSoft, FadeOutSoft, PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BorderWidth, MaxContentWidth, Radius, Spacing, Type, type StatusKey } from '@/constants/theme';
import { useControlHeight, useDense } from '@/hooks/use-dense';
import { useStatusColors, useTheme } from '@/hooks/use-theme';

/** On a sign-in style page, buttons fill the form's width. Elsewhere on a computer they're as wide as their label. */
const FillButtons = createContext(false);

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
  const dense = useDense();
  return (
    <ThemedView type="page" role="main" style={styles.fill}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.content, wide && styles.contentWide, !narrow && dense && styles.contentDocked, narrow && styles.contentNarrow]}
        contentInsetAdjustmentBehavior="automatic"
        // iPhone: scroll the field being typed in above the keyboard, and let one tap press a button while it's open.
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled">
        <FillButtons value={!!narrow}>{children}</FillButtons>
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
    <ThemedView style={[styles.card, { borderColor: useTheme().backgroundSelected }]}>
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
      containerStyle={height < 44 && !fills ? styles.buttonHug : undefined}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.button,
        { minHeight: height },
        height < 44 && styles.buttonDense,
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
          height < 44 && styles.buttonTextDense,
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

/** Page heading with an optional line under it. */
export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={styles.header}>
      <ThemedText role="heading" aria-level={1} style={Type.h1}>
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
        </ThemedText>
        {onPress && <Icon name="chevron-right" size={14} color={theme.textTertiary} />}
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
    <ThemedView style={[styles.statRow, phone && styles.statRowPhone, { borderColor: theme.backgroundSelected }]}>
      {children}
    </ThemedView>
  );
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

/** Short records in one bordered list, a line between each. Children are ListRows. For records with several facts, use DataTable. */
export function List({
  children,
  empty,
  emptyHint,
}: {
  children?: ReactNode;
  empty?: string;
  /** One line of guidance under the empty message. */
  emptyHint?: string;
}) {
  const theme = useTheme();
  const items = Children.toArray(children);
  if (items.length === 0) {
    return empty ? <EmptyState title={empty} hint={emptyHint} /> : null;
  }
  return (
    <View role="list" style={[styles.list, { backgroundColor: theme.background, borderColor: theme.backgroundSelected }]}>
      {items.map((item, i) => (
        <View key={i} role="listitem" style={i > 0 && { borderTopWidth: BorderWidth, borderTopColor: theme.backgroundSelected }}>
          {item}
        </View>
      ))}
    </View>
  );
}

/** One line of a List: title and details, with a status or a button on the right. */
export function ListRow({ title, detail, right }: { title: string; detail?: string; right?: ReactNode }) {
  const phone = useWindowDimensions().width < 600;
  return (
    <View style={styles.listRow}>
      <View style={styles.listText}>
        <ThemedText type="smallBold">{title}</ThemedText>
        {detail && (
          <ThemedText type="small" themeColor="textSecondary">
            {detail}
          </ThemedText>
        )}
      </View>
      {right && <View style={[styles.listRight, phone && styles.listRightPhone]}>{right}</View>}
    </View>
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
  contentWide: { maxWidth: 1160 },
  /** Beside the docked sidebar, content starts under the page title instead of floating in the middle. */
  contentDocked: { alignSelf: 'flex-start', paddingHorizontal: Spacing.four, paddingTop: Spacing.four },
  contentNarrow: { maxWidth: 440, paddingTop: Spacing.five },
  header: { gap: Spacing.one },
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
  statLabelRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.half, flexShrink: 1 },
  statLabel: { flexShrink: 1 },
  statValue: { ...Type.stat, fontVariant: ['tabular-nums'] },
  statValuePhone: { fontSize: 20, lineHeight: 26, textAlign: 'right' },
  statLoading: { width: 56, height: 20, borderRadius: 4, marginVertical: 5 },
  empty: {
    borderWidth: BorderWidth,
    borderRadius: Radius.card,
    padding: Spacing.three + Spacing.one,
    gap: Spacing.half,
    alignItems: 'flex-start',
  },
  emptyTitle: { fontSize: 14, lineHeight: 20, fontWeight: 500 },
  emptyAction: { marginTop: Spacing.two + Spacing.one },
  emptyHint: { maxWidth: 560 },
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
  pageTopAction: { flexGrow: 0 },
  disclosure: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    alignSelf: 'flex-start',
    minHeight: 44,
  },
  list: { borderWidth: BorderWidth, borderRadius: Radius.card, overflow: 'hidden' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 56, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two + 2 },
  listText: { flex: 1, minWidth: 0 },
  // A badge and a button side by side would squeeze the title on a phone.
  listRightPhone: { flexDirection: 'column', alignItems: 'flex-end', gap: Spacing.two },
  listRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  section: { gap: Spacing.three },
  sectionHead: { gap: Spacing.half },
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
    paddingVertical: Spacing.three - Spacing.one,
    paddingHorizontal: Spacing.four,
    borderRadius: Radius.button,
    borderWidth: BorderWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonHug: { alignItems: 'flex-start' },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  buttonDense: { paddingVertical: Spacing.one, paddingHorizontal: Spacing.three - Spacing.half },
  buttonTextDense: { fontSize: 14 },
  buttonText: { textAlign: 'center', fontWeight: 500, fontSize: 15, lineHeight: 20, letterSpacing: -0.1 },
  pill: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    borderRadius: Radius.pill,
    overflow: 'hidden',
    ...Type.badge,
  },
});
