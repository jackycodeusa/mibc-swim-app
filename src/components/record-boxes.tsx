import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { BoxGrid } from '@/components/controls';
import { useGrowing } from '@/components/grow';
import { Icon } from '@/components/icons';
import { useBoxStyle, useLift } from '@/components/lift-box';
import { FadeInSoft, PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export interface RecordField<Row> {
  title: string;
  /** Text or a control. Empty text leaves the line out. */
  cell: (row: Row) => ReactNode;
  /** Shown at the top right, beside the name, for a status badge. */
  corner?: boolean;
  /** Shown along the bottom without its title, for buttons. */
  foot?: boolean;
}

const isText = (value: ReactNode): value is string | number => typeof value === 'string' || typeof value === 'number';
const isEmpty = (value: ReactNode) => value === undefined || value === null || value === false || value === '';

/**
 * Records as separate small boxes, side by side. The first field is the
 * record's name; the rest are "label  value" lines. With `detail`, clicking a
 * box opens it to show more, such as actions, and clicking its top again
 * closes it. A box that opens has fields for reading only, since the whole
 * box is the button.
 */
export function RecordBoxes<Row>({
  label,
  fields,
  rows,
  rowKey,
  rowName,
  detail,
  startOpen,
  min = 260,
  onMore,
}: {
  /** What the boxes list, for screen readers. */
  label: string;
  fields: RecordField<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  /** The record's name, for the button that opens it. */
  rowName: (row: Row) => string;
  /** What opening a box shows. Return nothing for a record that has no more to show. */
  detail?: (row: Row) => ReactNode;
  /** Boxes that start open because they need something done. */
  startOpen?: (row: Row) => boolean;
  /** Narrowest a box gets before there are fewer side by side. */
  min?: number;
  /** There are more rows on the server: called when the end is near. */
  onMore?: () => void;
}) {
  const grow = useGrowing(rows.length, onMore);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const items = rows.slice(0, grow.count).map((row) => {
    const more = detail?.(row) || undefined;
    return { row, key: rowKey(row), more, open: !!more && (toggled[rowKey(row)] ?? startOpen?.(row) ?? false) };
  });
  return (
    // While one is open the others keep their own height instead of stretching to match it.
    <BoxGrid min={min} label={label} hug={items.some((i) => i.open)} grow={grow}>
      {items.map(({ row, key, more, open }) => (
        <RecordBox
          key={key}
          fields={fields}
          row={row}
          name={rowName(row)}
          more={more}
          open={open}
          onToggle={() => setToggled((t) => ({ ...t, [key]: !open }))}
        />
      ))}
    </BoxGrid>
  );
}

function RecordBox<Row>({
  fields,
  row,
  name,
  more,
  open,
  onToggle,
}: {
  fields: RecordField<Row>[];
  row: Row;
  name: string;
  more?: ReactNode;
  open: boolean;
  onToggle: () => void;
}) {
  const theme = useTheme();
  const base = useBoxStyle();
  const [headHeight, setHeadHeight] = useState(0);
  // An open box holds buttons and text boxes, so it stays still.
  const { handlers, moving } = useLift(!!more && !open);
  const [first, ...rest] = fields;
  const title = first.cell(row);
  const lines = rest.filter((f) => !f.corner && !f.foot).map((f) => ({ title: f.title, value: f.cell(row) }));
  const foot = rest.filter((f) => f.foot);
  return (
    <View style={styles.fill}>
      {!!more && (
        // Closed, the whole box is the button. Open, only its top is, so the controls below can be used.
        <PressScale
          accessibilityRole="button"
          accessibilityLabel={`${open ? 'Hide' : 'Show'} details for ${name}`}
          aria-expanded={open}
          onPress={onToggle}
          {...handlers}
          containerStyle={[styles.target, open ? { height: headHeight } : { bottom: 0 }]}
          style={styles.targetFill}
        />
      )}
      <Animated.View style={[base, styles.box, open && { borderColor: theme.link }, moving]}>
        <View onLayout={(e) => setHeadHeight(e.nativeEvent.layout.height)} style={styles.head}>
          <View style={styles.top}>
            <View style={styles.title}>
              <View style={styles.name}>{isText(title) ? <ThemedText style={Type.cardTitle}>{title}</ThemedText> : title}</View>
              {rest
                .filter((f) => f.corner)
                .map((f) => (
                  <View key={f.title}>{f.cell(row)}</View>
                ))}
            </View>
            {!!more && <View style={styles.chevron}><Icon name={open ? 'chevron-down' : 'chevron-right'} size={16} color={theme.textSecondary} /></View>}
          </View>
          {lines
            .filter((l) => !isEmpty(l.value))
            .map((l) => (
              <View key={l.title} style={[styles.line, !isText(l.value) && styles.controlLine]}>
                <ThemedText type="small" themeColor="textSecondary" style={styles.lineLabel}>
                  {l.title}
                </ThemedText>
                {isText(l.value) ? (
                  <ThemedText type="small" style={styles.lineValue}>
                    {l.value}
                  </ThemedText>
                ) : (
                  <View style={[styles.lineValue, styles.controlValue]}>{l.value}</View>
                )}
              </View>
            ))}
        </View>
        {foot.length > 0 && (
          <View style={styles.foot}>
            {foot.map((f) => (
              <View key={f.title}>{f.cell(row)}</View>
            ))}
          </View>
        )}
        {open && (
          <Animated.View entering={FadeInSoft} style={styles.detail}>
            {more}
          </Animated.View>
        )}
      </Animated.View>
    </View>
  );
}

const PAD = Spacing.three;

const styles = StyleSheet.create({
  fill: { flexGrow: 1 },
  target: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 1 },
  targetFill: { flexGrow: 1, borderRadius: Radius.card },
  box: { flexGrow: 1, padding: 0, gap: 0 },
  head: { padding: PAD, gap: Spacing.one },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two, marginBottom: Spacing.one },
  chevron: { paddingTop: 3 },
  // A badge that doesn't fit beside a long name goes under it, instead of squeezing the name.
  title: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Spacing.two, rowGap: Spacing.one },
  name: { flexGrow: 1, flexShrink: 1 },
  line: { flexDirection: 'row', gap: Spacing.two },
  controlLine: { alignItems: 'center' },
  controlValue: { alignItems: 'flex-start' },
  lineLabel: { width: 88, flexShrink: 0 },
  lineValue: { flex: 1, minWidth: 0 },
  foot: { marginTop: 'auto', paddingHorizontal: PAD, paddingBottom: PAD },
  detail: { paddingHorizontal: PAD, paddingBottom: PAD, gap: Spacing.three },
});
