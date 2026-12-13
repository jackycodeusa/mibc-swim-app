import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/profile-menu';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * One person in a "who fits your times" list. A match shows normally with the
 * times you share; anyone outside your times is grayed out and says why.
 */
export function MatchRow({
  name,
  photo,
  lines,
  match,
  timesText,
  children,
}: {
  name: string;
  photo?: string;
  /** Short facts under the name, e.g. levels and ages. */
  lines: string[];
  match: boolean;
  /** "Free when you are: Tue 3:30 PM to 5:30 PM", or why they don't fit. */
  timesText: string;
  children?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View
      accessibilityLabel={`${name}${match ? ', fits your times' : ', outside your times'}`}
      style={[
        styles.row,
        match
          ? { borderColor: theme.tint, backgroundColor: theme.background }
          : { borderColor: theme.backgroundSelected, backgroundColor: theme.backgroundElement },
      ]}>
      <View style={[styles.main, !match && styles.grayed]}>
        <Avatar photo={photo} size={44} label={name} />
        <View style={styles.text}>
          <ThemedText type="smallBold">{name}</ThemedText>
          {lines.map((l) => (
            <ThemedText key={l} type="small" themeColor="textSecondary">
              {l}
            </ThemedText>
          ))}
          <ThemedText type="small" style={{ color: match ? '#2F7D4F' : theme.textSecondary }}>
            {match ? '✓ ' : ''}
            {timesText}
          </ThemedText>
        </View>
      </View>
      {children}
    </View>
  );
}

/** Heading over each group: "Fits your times (3)". */
export function MatchHeading({ title, count }: { title: string; count: number }) {
  return (
    <ThemedText type="smallBold" themeColor="textSecondary" style={styles.heading}>
      {title} ({count})
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  row: { borderWidth: 1, borderRadius: Radius.card, padding: Spacing.three, gap: Spacing.two },
  main: { flexDirection: 'row', gap: Spacing.three, alignItems: 'flex-start' },
  grayed: { opacity: 0.5 },
  text: { flex: 1, gap: 2 },
  heading: { marginTop: Spacing.two, textTransform: 'uppercase', letterSpacing: 0.6, fontSize: 12 },
});
