import { useState } from 'react';
import { ArrowButton } from '@/components/arrow-button';
import { RecordBoxes } from '@/components/record-boxes';
import { StyleSheet, View } from 'react-native';

import { Button, ButtonRow, EmptyState, Section, StatRow, StatTile } from '@/components/basics';
import { SelectMenu } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getBillingMonths, getFamilies, getMemberCharges, markChargesBilled } from '@/data/api';
import { useFamilyLookup } from '@/data/lookup';
import { useData } from '@/data/use-data';
import { ErrorText } from '@/features/manager/field';
import { billingMonthOf, monthName, totalCents } from '@/features/payments/member-billing';
import { dollars } from '@/features/payments/price';
import { LoadError } from '@/features/records/load-error';
import { saveFile } from '@/features/records/save-file';
import { buildXlsx } from '@/features/records/xlsx';
import { Tag } from '@/features/vouchers/tag';
import { useAction } from '@/hooks/use-action';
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

/**
 * Manager: lessons and group programs charged to member accounts, per statement month and per
 * member. Download the month for the club's billing (the same way the club
 * adds other charges to the monthly member statement), then mark it billed.
 */
export function ManagerBilling() {
  const thisMonth = billingMonthOf(new Date().toISOString());
  const [month, setMonthState] = useState(thisMonth);
  const { data: loaded, error: loadError } = useData(async () => ({ month, charges: await getMemberCharges({ billingMonth: month }) }), [month]);
  // Never another month's charges under this month's name.
  const charges = loaded?.month === month ? loaded.charges : undefined;
  const { data: billed } = useData(() => getBillingMonths());
  const familyOf = useFamilyLookup();
  const firstMonth = shiftMonth(thisMonth, -MONTHS_BACK);
  const lastMonth = shiftMonth(thisMonth, MONTHS_AHEAD);
  const { busy, error, run } = useAction();
  const [message, setMessage] = useState<string>();
  // A "Saved …" or "… marked as billed" line belongs to the month it was for.
  const setMonth = (next: string) => {
    setMonthState(next);
    setMessage(undefined);
  };

  const months = [...new Set([thisMonth, month, ...(billed ?? [])])].sort().reverse();
  const rows = charges ?? [];
  const pending = rows.filter((c) => c.status === 'pending');
  const byMember = new Map<string, MemberCharge[]>();
  for (const c of rows) {
    const list = byMember.get(c.memberId);
    if (list) list.push(c);
    else byMember.set(c.memberId, [c]);
  }
  const familyName = (id: string) => familyOf(id)?.guardianName ?? '';

  async function download() {
    const name = `MIBC-swim-charges-${month}.xlsx`;
    const families = await getFamilies({ ids: [...new Set(rows.map((c) => c.familyId))] });
    const names = new Map(families.map((f) => [f.id, f.guardianName]));
    const nameOf = (id: string) => names.get(id) ?? '';
    const file = buildXlsx([
      {
        name: 'By member',
        header: ['Member ID', 'Family', 'Charges', 'Total ($)', 'Billing'],
        rows: [...byMember.entries()].map(([memberId, list]) => [
          memberId,
          nameOf(list[0].familyId),
          list.length,
          totalCents(list) / 100,
          list.every((c) => c.status === 'billed') ? 'On statement' : 'To bill',
        ]),
        widths: [12, 22, 8, 10, 13],
      },
      {
        name: 'Each charge',
        header: ['Member ID', 'Family', 'Charge', 'Amount ($)', 'Billing', 'Booking ID'],
        rows: rows.map((c) => [c.memberId, nameOf(c.familyId), c.description, c.amountCents / 100, c.status === 'billed' ? 'On statement' : 'To bill', c.requestId]),
        widths: [12, 22, 60, 10, 13, 12],
      },
    ]);
    await saveFile(name, file, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    setMessage(`Saved ${name}`);
  }

  return (
    <View style={styles.wrap}>
      <ThemedText type="small" themeColor="textSecondary">
        Monthly charges to export for member statements.
      </ThemedText>
      <View style={styles.monthRow}>
        <ArrowButton dir={-1} label="Previous month" disabled={month <= firstMonth} onPress={() => setMonth(shiftMonth(month, -1))} />
        <View style={styles.monthPick}>
          <SelectMenu title="Statement month" options={months.map((m) => ({ value: m, label: monthName(m) }))} value={month} onChange={setMonth} />
        </View>
        <ArrowButton dir={1} label="Next month" disabled={month >= lastMonth} onPress={() => setMonth(shiftMonth(month, 1))} />
      </View>
      {rows.length > 0 && (
        <StatRow>
          <StatTile value={dollars(totalCents(rows))} label={`Charged in ${monthName(month)}`} />
          <StatTile value={dollars(totalCents(pending))} label="Not on a statement yet" />
          <StatTile value={byMember.size} label={byMember.size === 1 ? 'Member account' : 'Member accounts'} />
        </StatRow>
      )}
      {!charges ? (
        loadError ? (
          <LoadError what="Charges" error={loadError} />
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            Loading…
          </ThemedText>
        )
      ) : rows.length === 0 ? (
        <EmptyState title={`Nothing to bill for ${monthName(month)}.`} />
      ) : (
        <View style={styles.actions}>
          <ButtonRow>
            <Button title={busy === 'excel' ? 'Making the file…' : 'Download for billing (Excel)'} disabled={!!busy} onPress={() => run('excel', download)} />
            {pending.length > 0 && (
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
            )}
          </ButtonRow>
          {pending.length === 0 && (
            <ThemedText type="small" themeColor="textSecondary">
              Everything for {monthName(month)} is already on a statement.
            </ThemedText>
          )}
          {message && <ThemedText type="small">{message}</ThemedText>}
          <ErrorText>{error}</ErrorText>
        </View>
      )}
      {rows.length > 0 && (
        <Section title="By member account">
          <RecordBoxes
            label="Charges by member account"
            rows={[...byMember.entries()].map(([memberId, list]) => ({ memberId, list }))}
            rowKey={(m) => m.memberId}
            rowName={(m) => familyName(m.list[0].familyId)}
            fields={[
              { title: 'Family', cell: (m) => familyName(m.list[0].familyId) },
              { title: 'Member ID', cell: (m) => m.memberId },
              { title: 'Charges', cell: (m) => m.list.map((c) => c.description).join('\n') },
              { title: 'Total', cell: (m) => dollars(totalCents(m.list)) },
              {
                title: 'Status',
                corner: true,
                cell: (m) => (m.list.every((c) => c.status === 'billed') ? <Tag label="On statement" tone="done" /> : <Tag label="To bill" tone="waiting" />),
              },
            ]}
          />
        </Section>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
  actions: { gap: Spacing.two },
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, maxWidth: 320 },
  monthPick: { flex: 1 },
});
