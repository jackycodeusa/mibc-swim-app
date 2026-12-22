import { StyleSheet, View } from 'react-native';

import { EmptyState, List, ListRow, Section, StatRow, StatTile } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getFamily, getMemberCharges } from '@/data/api';
import { useData } from '@/data/use-data';
import { monthName, totalCents } from '@/features/payments/member-billing';
import { dollars } from '@/features/payments/price';
import { LoadError } from '@/features/records/load-error';
import { Tag } from '@/features/vouchers/tag';

/**
 * Family: lessons and group programs charged to their club member account, by statement month.
 * Nothing to pay in the app: they show up on the club's monthly statement.
 */
export function MemberAccount({ familyId }: { familyId: string }) {
  const { data: family } = useData(() => getFamily(familyId), [familyId]);
  const { data: charges, error: loadError } = useData(() => getMemberCharges({ familyId }), [familyId]);
  const list = charges ?? [];
  const pending = list.filter((c) => c.status === 'pending');
  const months = [...new Set(list.map((c) => c.billingMonth))].sort().reverse();

  return (
    <View style={styles.wrap}>
      {/* An ID is a label, not a number to compare: it sits on its own line so it never breaks inside a stat tile. */}
      <View style={styles.idLine}>
        <ThemedText type="small" themeColor="textSecondary">
          Member number
        </ThemedText>
        <ThemedText type="smallBold" numberOfLines={1} selectable style={styles.id}>
          {family?.memberId ?? '—'}
        </ThemedText>
      </View>
      {pending.length > 0 && (
        <StatRow>
          <StatTile value={dollars(totalCents(pending))} label="Not billed yet" />
          <StatTile value={pending.length} label={pending.length === 1 ? 'Charge to bill' : 'Charges to bill'} />
        </StatRow>
      )}
      <ThemedText type="small" themeColor="textSecondary">
        Charges appear on your monthly club statement.
      </ThemedText>
      {!charges && loadError && <LoadError what="Your charges" error={loadError} />}
      {charges && months.length === 0 && <EmptyState title="No charges yet." hint="Lessons and group programs charged to your account are listed here by month." />}
      {months.map((m) => {
        const rows = list.filter((c) => c.billingMonth === m);
        return (
          <Section key={m} title={`${monthName(m)} statement, ${dollars(totalCents(rows))}`}>
            <List>
              {rows.map((c, i) => (
                <ListRow
                  key={c.id}
                  first={i === 0}
                  title={dollars(c.amountCents)}
                  detail={c.description}
                  right={<Tag label={c.status === 'billed' ? 'On statement' : 'Not billed yet'} tone={c.status === 'billed' ? 'done' : 'waiting'} />}
                />
              ))}
            </List>
          </Section>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
  idLine: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: Spacing.two },
  id: { fontVariant: ['tabular-nums'] },
});
