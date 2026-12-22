import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icons';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Radius, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export interface Column<Row> {
  title: string;
  /** Text or a control. Empty text leaves the cell blank, and its line out on a phone. */
  cell: (row: Row) => ReactNode;
  /** Share of the width (default 1). */
  flex?: number;
  /** Or a fixed width, for badges and switches. */
  width?: number;
  /** On a phone, shown at the right of the row's first line instead of on a line of its own. */
  corner?: boolean;
}

/** Narrower than this, each row stacks its cells as "label  value" lines. */
const TABLE_MIN = 680;
const CHEVRON = 20;

const isText = (value: ReactNode): value is string | number => typeof value === 'string' || typeof value === 'number';
const isEmpty = (value: ReactNode) => value === undefined || value === null || value === false || value === '';

/**
 * Records in rows under column headings. The first column is the record's
 * name. With `detail`, a row opens to show more, such as the actions that
 * don't belong on every line; its cells are then for reading only, since the
 * whole row is the button. A column with nothing in it is left out.
 */
export function DataTable<Row>({
  label,
  columns: allColumns,
  rows,
  rowKey,
  rowName,
  detail,
  startOpen,
}: {
  /** What the table lists, for screen readers. */
  label: string;
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  /** The record's name, for the button that opens it. */
  rowName: (row: Row) => string;
  /** What opening a row shows. Return nothing for a row that has no more to show. */
  detail?: (row: Row) => ReactNode;
  /** Rows that start open because they need something done. */
  startOpen?: (row: Row) => boolean;
}) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const stacked = width < TABLE_MIN;
  // A column nobody has anything in only takes room from the others.
  const columns = allColumns.filter((c) => rows.some((row) => !isEmpty(c.cell(row))));

  return (
    <View
      role="table"
      aria-label={label}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.table, { backgroundColor: theme.background, borderColor: theme.backgroundSelected }]}>
      {!stacked && (
        <View role="row" style={[styles.row, styles.head, { backgroundColor: theme.page }]}>
          {columns.map((c) => (
            <View key={c.title} role="columnheader" style={cellSize(c)}>
              <ThemedText themeColor="textSecondary" style={Type.label} numberOfLines={1}>
                {c.title}
              </ThemedText>
            </View>
          ))}
          {detail && <View style={styles.chevron} />}
        </View>
      )}
      {rows.map((row, i) => {
        const key = rowKey(row);
        const more = detail?.(row);
        const open = !!more && (toggled[key] ?? startOpen?.(row) ?? false);
        const divider = { borderTopColor: theme.backgroundSelected, borderTopWidth: i === 0 && stacked ? 0 : BorderWidth };
        return (
          <View key={key} style={divider}>
            <View role="row" style={stacked ? styles.stackedRow : styles.row}>
              {!!more && (
                <PressScale
                  accessibilityRole="button"
                  accessibilityLabel={`${open ? 'Hide' : 'Show'} details for ${rowName(row)}`}
                  aria-expanded={open}
                  onPress={() => setToggled((t) => ({ ...t, [key]: !open }))}
                  containerStyle={StyleSheet.absoluteFill}
                  style={({ hovered }) => [StyleSheet.absoluteFill, hovered && { backgroundColor: theme.page }]}
                />
              )}
              <View pointerEvents={more ? 'none' : 'auto'} style={stacked ? styles.stackedBody : styles.cells}>
                {stacked ? <StackedCells columns={columns} row={row} /> : <Cells columns={columns} row={row} />}
              </View>
              {detail && (
                <View pointerEvents="none" style={[styles.chevron, stacked && styles.stackedChevron]}>
                  {!!more && <Icon name={open ? 'chevron-down' : 'chevron-right'} size={16} color={theme.textTertiary} />}
                </View>
              )}
            </View>
            {open && <View style={styles.detail}>{more}</View>}
          </View>
        );
      })}
    </View>
  );
}

function Cells<Row>({ columns, row }: { columns: Column<Row>[]; row: Row }) {
  return columns.map((c, i) => {
    const value = c.cell(row);
    return (
      <View key={c.title} role="cell" style={cellSize(c)}>
        {isText(value) ? <ThemedText type={i === 0 ? 'smallBold' : 'small'}>{value}</ThemedText> : value}
      </View>
    );
  });
}

function StackedCells<Row>({ columns, row }: { columns: Column<Row>[]; row: Row }) {
  const [first, ...rest] = columns;
  const name = first.cell(row);
  const lines = rest.filter((c) => !c.corner).map((c) => ({ title: c.title, value: c.cell(row) }));
  return (
    <>
      <View style={styles.stackedTop}>
        <View role="cell" style={styles.stackedName}>
          {isText(name) ? <ThemedText style={Type.cardTitle}>{name}</ThemedText> : name}
        </View>
        {rest
          .filter((c) => c.corner)
          .map((c) => (
            <View key={c.title} role="cell">
              {c.cell(row)}
            </View>
          ))}
      </View>
      {lines
        .filter((l) => !isEmpty(l.value))
        .map((l) => (
          <View key={l.title} role="cell" style={[styles.line, !isText(l.value) && styles.controlLine]}>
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
    </>
  );
}

function cellSize({ flex = 1, width }: { flex?: number; width?: number }) {
  return width ? { width } : { flex, flexBasis: 0, minWidth: 0 };
}

const styles = StyleSheet.create({
  table: { borderWidth: BorderWidth, borderRadius: Radius.card, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 52, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  cells: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  head: { minHeight: 36, paddingVertical: Spacing.one },
  chevron: { width: CHEVRON, alignItems: 'flex-end' },
  stackedRow: { flexDirection: 'row', padding: Spacing.three },
  stackedBody: { flex: 1, minWidth: 0, gap: Spacing.one },
  stackedTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginBottom: Spacing.half },
  stackedName: { flex: 1, minWidth: 0 },
  stackedChevron: { paddingTop: Spacing.one, marginLeft: Spacing.one },
  line: { flexDirection: 'row', gap: Spacing.two },
  controlLine: { alignItems: 'center' },
  controlValue: { alignItems: 'flex-start' },
  lineLabel: { width: 96, flexShrink: 0 },
  lineValue: { flex: 1, minWidth: 0 },
  detail: { paddingHorizontal: Spacing.three, paddingTop: Spacing.two, paddingBottom: Spacing.three, gap: Spacing.three },
});
