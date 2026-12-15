import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, EmptyState, List, ListRow, Section, StatRow, StatTile } from '@/components/basics';
import { SelectMenu } from '@/components/controls';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Radius, Spacing } from '@/constants/theme';
import { getFamilies, getMemberCharges, markChargesBilled } from '@/data/api';
import { useData } from '@/data/use-data';
import { ErrorText } from '@/features/manager/field';
import { billingMonthOf, monthName, totalCents } from '@/features/payments/member-billing';
import { dollars } from '@/features/payments/price';
import { saveFile } from '@/features/records/save-file';
import { buildXlsx } from '@/features/records/xlsx';
import { Tag } from '@/features/vouchers/tag';
import { useAction } from '@/hooks/use-action';
import { useTheme } from '@/hooks/use-theme';
import type { MemberCharge } from '@/types/booking';

/** "2027-01" plus or minus some months. */
function shiftMonth(month: string, by: number) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** How far the arrows go from this month: 2 years back, 1 year ahead. */
const MONTHS_BACK = 24;
const MONTHS_AHEAD = 12;

/** A square previous / next month button. */
function MonthArrow({ dir, onPress, disabled }: { dir: -1 | 1; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={dir < 0 ? 'Previous month' : 'Next month'}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ hovered }) => [
        styles.arrow,
        {
          borderColor: theme.backgroundSelected,
          backgroundColor: hovered && !disabled ? theme.tintSoft : theme.background,
          opacity: disabled ? 0.4 : 1,
        },
      ]}>
      <ThemedText style={[styles.arrowText, { color: theme.link }]}>{dir < 0 ? '‹' : '›'}</ThemedText>
    </PressScale>
  );
}

/**
 * Manager: lessons charged to member accounts, per statement month and per
 * member. Download the month for the club's billing (the same way the club
 * adds other charges to the monthly member statement), then mark it billed.
 */
export function ManagerBilling() {
  const { data: charges } = useData(() => getMemberCharges());
  const { data: families } = useData(() => getFamilies());
  const thisMonth = billingMonthOf(new Date().toISOString());
  const [month, setMonthState] = useState(thisMonth);
  const firstMonth = shiftMonth(thisMonth, -MONTHS_BACK);
  const lastMonth = shiftMonth(thisMonth, MONTHS_AHEAD);
  const { busy, error, run } = useAction();
  const [message, setMessage] = useState<string>();
  // A "Saved …" or "… marked as billed" line belongs to the month it was for.
  const setMonth = (next: string) => {
    setMonthState(next);
    setMessage(undefined);
  };

  const all = charges ?? [];
  const months = [...new Set([thisMonth, month, ...all.map((c) => c.billingMonth)])].sort().reverse();
  const rows = all.filter((c) => c.billingMonth === month);
  const pending = rows.filter((c) => c.status === 'pending');
  const byMember = new Map<string, MemberCharge[]>();
  for (const c of rows) byMember.set(c.memberId, [...(byMember.get(c.memberId) ?? []), c]);
  const familyName = (id: string) => families?.find((f) => f.id === id)?.guardianName ?? '';

  async function download() {
    const name = `MIBC-lesson-charges-${month}.xlsx`;
    const file = buildXlsx([
      {
        name: 'By member',
        header: ['Member ID', 'Family', 'Lessons', 'Total ($)', 'Billing'],
        rows: [...byMember.entries()].map(([memberId, list]) => [
          memberId,
          familyName(list[0].familyId),
          list.length,
          totalCents(list) / 100,
          list.every((c) => c.status === 'billed') ? 'On statement' : 'To bill',
        ]),
        widths: [12, 22, 8, 10, 13],
      },
      {
        name: 'Each lesson',
        header: ['Member ID', 'Family', 'Lesson', 'Amount ($)', 'Billing', 'Booking ID'],
        rows: rows.map((c) => [c.memberId, familyName(c.familyId), c.description, c.amountCents / 100, c.status === 'billed' ? 'On statement' : 'To bill', c.requestId]),
        widths: [12, 22, 60, 10, 13, 12],
      },
    ]);
    await saveFile(name, file, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    setMessage(`Saved ${name}`);
  }

  return (
    <View style={styles.wrap}>
      <ThemedText type="small" themeColor="textSecondary">
        Families book lessons with “Charge to member account”. Each month, download the charges and add them to the club’s member
        statements, then mark the month as billed.
      </ThemedText>
      <View style={styles.monthRow}>
        <MonthArrow dir={-1} disabled={month <= firstMonth} onPress={() => setMonth(shiftMonth(month, -1))} />
        <View style={styles.monthPick}>
          <SelectMenu title="Statement month" options={months.map((m) => ({ value: m, label: monthName(m) }))} value={month} onChange={setMonth} />
        </View>
        <MonthArrow dir={1} disabled={month >= lastMonth} onPress={() => setMonth(shiftMonth(month, 1))} />
      </View>
      <StatRow>
        <StatTile value={dollars(totalCents(rows))} label={`Charged in ${monthName(month)}`} />
        <StatTile value={dollars(totalCents(pending))} label="Not on a statement yet" />
        <StatTile value={byMember.size} label={byMember.size === 1 ? 'Member account' : 'Member accounts'} />
      </StatRow>
      {rows.length === 0 ? (
        <EmptyState
          title={`Nothing to bill for ${monthName(month)}`}
          hint="No family charged a lesson to their member account this month, so there is nothing to download or mark as billed. Use the arrows to look at another month."
        />
      ) : (
        <Card>
          <View style={styles.row}>
            <View style={styles.grow}>
              <Button title={busy === 'excel' ? 'Making the file…' : 'Download for billing (Excel)'} disabled={!!busy || rows.length === 0} onPress={() => run('excel', download)} />
            </View>
            {pending.length > 0 && (
              <View style={styles.grow}>
                <Button
                  title={busy === 'bill' ? 'Saving…' : `Mark ${pending.length} ${pending.length === 1 ? 'charge' : 'charges'} as on the statement`}
                  variant="secondary"
                  disabled={!!busy}
                  onPress={() =>
                    run('bill', async () => {
                      const n = await markChargesBilled(month, pending.map((c) => c.id));
                      setMessage(`${n} ${n === 1 ? 'charge' : 'charges'} marked as billed.`);
                    })
                  }
                />
              </View>
            )}
          </View>
          {pending.length === 0 && (
            <ThemedText type="small" themeColor="textSecondary">
              Everything for {monthName(month)} is already on a statement.
            </ThemedText>
          )}
          {message && <ThemedText type="small">{message}</ThemedText>}
          <ErrorText>{error}</ErrorText>
        </Card>
      )}
      {rows.length > 0 && (
        <Section title="By member account">
          <List empty="No lessons charged this month.">
            {[...byMember.entries()].map(([memberId, list], i) => (
              <ListRow
                key={memberId}
                first={i === 0}
                title={`${memberId}, ${familyName(list[0].familyId)}`}
                detail={`${list.length} lesson${list.length === 1 ? '' : 's'}, ${list.map((c) => c.description).join('; ')}`}
                right={
                  <View style={{ alignItems: 'flex-end', gap: Spacing.one }}>
                    <ThemedText type="smallBold">{dollars(totalCents(list))}</ThemedText>
                    <Tag label={list.every((c) => c.status === 'billed') ? 'On statement' : 'To bill'} tone={list.every((c) => c.status === 'billed') ? 'done' : 'waiting'} />
                  </View>
                }
              />
            ))}
          </List>
        </Section>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  grow: { flexGrow: 1, flexBasis: 200 },
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, maxWidth: 480 },
  monthPick: { flex: 1 },
  arrow: {
    width: 48,
    height: 48,
    borderWidth: BorderWidth,
    borderRadius: Radius.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowText: { fontSize: 26, lineHeight: 28, fontWeight: 700 },
});
