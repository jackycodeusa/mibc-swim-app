import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, List, ListRow, Section, StatRow, StatTile } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getFamilies, getMemberCharges, markChargesBilled } from '@/data/api';
import { useData } from '@/data/use-data';
import { Chips } from '@/features/lesson-records/chips';
import { ErrorText } from '@/features/manager/field';
import { billingMonthOf, monthName, totalCents } from '@/features/payments/member-billing';
import { dollars } from '@/features/payments/price';
import { saveFile } from '@/features/records/save-file';
import { buildXlsx } from '@/features/records/xlsx';
import { Tag } from '@/features/vouchers/tag';
import { useAction } from '@/hooks/use-action';
import type { MemberCharge } from '@/types/booking';

/**
 * Manager: lessons charged to member accounts, per statement month and per
 * member. Download the month for the club's billing (the same way the club
 * adds other charges to the monthly member statement), then mark it billed.
 */
export function ManagerBilling() {
  const { data: charges } = useData(() => getMemberCharges());
  const { data: families } = useData(() => getFamilies());
  const thisMonth = billingMonthOf(new Date().toISOString());
  const [month, setMonth] = useState(thisMonth);
  const { busy, error, run } = useAction();
  const [message, setMessage] = useState<string>();

  const all = charges ?? [];
  const months = [...new Set([thisMonth, ...all.map((c) => c.billingMonth)])].sort().reverse();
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
      <Chips options={months.map((m) => ({ value: m, label: monthName(m) }))} value={month} onChange={setMonth} />
      <StatRow>
        <StatTile value={dollars(totalCents(rows))} label={`Charged in ${monthName(month)}`} />
        <StatTile value={dollars(totalCents(pending))} label="Not on a statement yet" />
        <StatTile value={byMember.size} label={byMember.size === 1 ? 'Member account' : 'Member accounts'} />
      </StatRow>
      <Card>
        <View style={styles.row}>
          <View style={styles.grow}>
            <Button title={busy === 'excel' ? 'Making the file…' : 'Download for billing (Excel)'} disabled={!!busy || rows.length === 0} onPress={() => run('excel', download)} />
          </View>
          {pending.length > 0 && (
            <View style={styles.grow}>
              <Button
                title={
                  busy === 'bill'
                    ? 'Saving…'
                    : `Mark ${pending.length} ${pending.length === 1 ? 'charge' : 'charges'} as on the statement`
                }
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
        {message && <ThemedText type="small">{message}</ThemedText>}
        <ErrorText>{error}</ErrorText>
      </Card>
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
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  grow: { flexGrow: 1, flexBasis: 200 },
});
