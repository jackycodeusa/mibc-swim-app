import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Scrollable page with consistent padding. `wide` gives calendars more room on a computer; `narrow` suits a sign-in form. */
export function Screen({ children, wide, narrow }: { children: ReactNode; wide?: boolean; narrow?: boolean }) {
  return (
    <ThemedView type="page" style={styles.fill}>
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
        <ThemedText style={styles.sectionTitle}>{title}</ThemedText>
        {hint && (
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
    <ThemedView style={[styles.card, styles.raised, { borderColor: useTheme().backgroundSelected }]}>
      {children}
    </ThemedView>
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
}) {
  const theme = useTheme();
  const secondary = variant === 'secondary';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.button,
        secondary
          ? { backgroundColor: hovered || pressed ? theme.backgroundElement : 'transparent', borderColor: theme.backgroundSelected }
          : { backgroundColor: hovered || pressed ? theme.tintHover : theme.tint, borderColor: '#3E42A6' },
        disabled && { opacity: 0.5 },
      ]}>
      <ThemedText style={[styles.buttonText, { color: secondary ? theme.text : theme.onTint }]}>
        {title}
      </ThemedText>
    </Pressable>
  );
}

/** Page heading with an optional line under it. */
export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={styles.header}>
      <ThemedText style={styles.headerTitle}>{title}</ThemedText>
      {subtitle && <ThemedText themeColor="textSecondary">{subtitle}</ThemedText>}
    </View>
  );
}

/** A small number-and-label tile, e.g. "2  Waiting for review". */
export function StatTile({ value, label, color }: { value: string | number; label: string; color?: string }) {
  const theme = useTheme();
  return (
    <ThemedView style={[styles.stat, styles.raised, { borderColor: theme.backgroundSelected }]}>
      <View style={[styles.statAccent, { backgroundColor: color ?? theme.tint }]} />
      <ThemedText style={styles.statValue} numberOfLines={1}>
        {value}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
    </ThemedView>
  );
}

/** Row of StatTiles that wraps on narrow screens. */
export function StatRow({ children }: { children: ReactNode }) {
  return <View style={styles.statRow}>{children}</View>;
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

/** "Tue, Jan 12 · 4:00 PM" */
export function formatWhen(iso: string) {
  const d = new Date(iso);
  const date = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${date} · ${time}`;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.five,
    gap: Spacing.four,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  contentWide: { maxWidth: 1100 },
  contentNarrow: { maxWidth: 440, paddingTop: Spacing.five },
  header: { gap: Spacing.one },
  headerTitle: { fontSize: 24, lineHeight: 32, fontWeight: 700 },
  raised: { borderWidth: 1 },
  stat: {
    flexGrow: 1,
    flexBasis: 160,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three + Spacing.one,
    borderRadius: Radius.card,
    gap: Spacing.one,
    overflow: 'hidden',
  },
  statAccent: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3 },
  statValue: { fontSize: 22, lineHeight: 28, fontWeight: 700 },
  statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two + Spacing.one },
  section: { gap: Spacing.two + Spacing.one },
  sectionHead: { gap: Spacing.half },
  sectionTitle: { fontSize: 17, lineHeight: 24, fontWeight: 700 },
  card: { padding: Spacing.three + Spacing.one, borderRadius: Radius.card, gap: Spacing.two },
  button: {
    minHeight: 44,
    paddingVertical: Spacing.two + Spacing.one,
    paddingHorizontal: Spacing.four,
    borderRadius: Radius.button,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontWeight: 600, fontSize: 15, lineHeight: 20, letterSpacing: 0.2 },
  pill: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.two + Spacing.one,
    paddingVertical: Spacing.half,
    borderRadius: Radius.small,
    overflow: 'hidden',
    color: '#F3F4F8',
  },
});
