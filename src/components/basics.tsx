import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';

/** Scrollable page with consistent padding. `wide` gives calendars more room on a computer. */
export function Screen({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <ThemedView style={styles.fill}>
      <ScrollView
        contentContainerStyle={[styles.content, wide && styles.contentWide]}
        contentInsetAdjustmentBehavior="automatic">
        {children}
      </ScrollView>
    </ThemedView>
  );
}

export function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <ThemedView style={styles.section}>
      <ThemedView style={styles.sectionHead}>
        <ThemedText style={styles.sectionTitle}>{title}</ThemedText>
        {hint && (
          <ThemedText type="small" themeColor="textSecondary">
            {hint}
          </ThemedText>
        )}
      </ThemedView>
      {children}
    </ThemedView>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return (
    <ThemedView type="backgroundElement" style={styles.card}>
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
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        variant === 'secondary' && styles.buttonSecondary,
        (pressed || disabled) && { opacity: 0.6 },
      ]}>
      <ThemedText style={[styles.buttonText, variant === 'secondary' && styles.buttonTextSecondary]}>
        {title}
      </ThemedText>
    </Pressable>
  );
}

/** Page heading with an optional line under it. */
export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <ThemedView style={styles.header}>
      <ThemedText style={styles.headerTitle}>{title}</ThemedText>
      {subtitle && <ThemedText themeColor="textSecondary">{subtitle}</ThemedText>}
    </ThemedView>
  );
}

/** A small number-and-label tile, e.g. "2  Waiting for review". */
export function StatTile({ value, label, color = '#208AEF' }: { value: string | number; label: string; color?: string }) {
  return (
    <ThemedView type="backgroundElement" style={styles.stat}>
      <ThemedText style={[styles.statValue, { color }]} numberOfLines={1}>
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
  return <ThemedView style={styles.statRow}>{children}</ThemedView>;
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
      return '#CDEBFF';
    case 'pending':
      return '#FFE9B8';
    case 'approved':
    case 'confirmed':
      return '#C9F2D0';
    case 'denied':
    case 'cancelled':
      return '#FFD1D1';
    default:
      return '#E0E1E6';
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
    padding: Spacing.three,
    gap: Spacing.four,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  contentWide: { maxWidth: 1100 },
  header: { gap: Spacing.one },
  headerTitle: { fontSize: 28, lineHeight: 36, fontWeight: 700 },
  stat: { flexGrow: 1, flexBasis: 150, padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.half },
  statValue: { fontSize: 22, lineHeight: 28, fontWeight: 700 },
  statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  section: { gap: Spacing.two },
  sectionHead: { gap: Spacing.half },
  sectionTitle: { fontSize: 18, lineHeight: 26, fontWeight: 700 },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  button: {
    backgroundColor: '#208AEF',
    paddingVertical: Spacing.two + Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.two,
    alignItems: 'center',
  },
  buttonSecondary: { backgroundColor: 'transparent', borderWidth: 1, borderColor: '#208AEF' },
  buttonText: { color: '#ffffff', fontWeight: 600 },
  buttonTextSecondary: { color: '#208AEF' },
  pill: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    borderRadius: 999,
    overflow: 'hidden',
    color: '#1A1A1A',
  },
});
