import { Children, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { Expand } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Radius, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** One panel of related settings, a hairline between each. */
export function SettingsPanel({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const rows = Children.toArray(children);
  return (
    <View style={[styles.panel, { borderColor: theme.glassBorder, backgroundColor: theme.glass }]}>
      {rows.map((row, i) => (
        <View key={i} style={i > 0 && { borderTopWidth: BorderWidth, borderTopColor: theme.backgroundSelected }}>
          {row}
        </View>
      ))}
    </View>
  );
}

/**
 * One setting on one line: what it is on the left, its value or button on the
 * right. `more` slides open underneath, for a form or a warning that belongs
 * to this setting.
 */
export function SettingsRow({
  title,
  detail,
  value,
  action,
  open = false,
  more,
}: {
  title: string;
  detail?: string;
  value?: string;
  action?: ReactNode;
  open?: boolean;
  more?: ReactNode;
}) {
  // A sentence and a button don't fit side by side on a phone.
  const stack = useWindowDimensions().width < 600 && !!detail && !!action;
  return (
    <View style={styles.row}>
      <View style={[styles.line, stack && styles.lineStacked]}>
        <View style={[styles.words, !!value && styles.wordsFixed, stack && styles.wordsStacked]}>
          <ThemedText style={Type.cardTitle}>{title}</ThemedText>
          {detail && (
            <ThemedText type="small" themeColor="textSecondary">
              {detail}
            </ThemedText>
          )}
        </View>
        {value && (
          <ThemedText themeColor="textSecondary" style={styles.value}>
            {value}
          </ThemedText>
        )}
        {action}
      </View>
      {more && (
        <Expand open={open}>
          <View style={styles.more}>{more}</View>
        </Expand>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: BorderWidth, borderRadius: Radius.card, overflow: 'hidden' },
  row: { paddingHorizontal: Spacing.four, paddingVertical: Spacing.three },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.three, minHeight: 40 },
  lineStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: Spacing.three },
  words: { flexGrow: 1, flexShrink: 1, minWidth: 96 },
  /** Beside a value, the title keeps to its own width and the value gets the rest. */
  wordsFixed: { flexGrow: 0, flexShrink: 0, minWidth: 0 },
  wordsStacked: { flexGrow: 0 },
  value: { flex: 1, minWidth: 0, textAlign: 'right', overflowWrap: 'anywhere' } as object,
  more: { paddingTop: Spacing.four, paddingBottom: Spacing.two, maxWidth: 400 },
});
