import { StyleSheet, View } from 'react-native';

import { List, ListRow, Section, StatRow, StatTile } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getFamily, getMemberCharges } from '@/data/api';
import { useData } from '@/data/use-data';
import { monthName, totalCents } from '@/features/payments/member-billing';
import { dollars } from '@/features/payments/price';
import { Tag } from '@/features/vouchers/tag';

/**
 * Family: lessons charged to their club member account, by statement month.
 * Nothing to pay in the app: they show up on the club's monthly statement.
 */
export function MemberAccount({ familyId }: { familyId: string }) {
  const { data: family } = useData(() => getFamily(familyId), [familyId]);
  const { data: charges } = useData(() => getMemberCharges({ familyId }), [familyId]);
  const list = charges ?? [];
  const pending = list.filter((c) => c.status === 'pending');
  const months = [...new Set(list.map((c) => c.billingMonth))].sort().reverse();

  return (
    <View style={styles.wrap}>
      <StatRow>
        <StatTile value={family?.memberId ?? '…'} label="Member account" />
        <StatTile value={dollars(totalCents(pending))} label="Not billed yet" />
        <StatTile value={pending.length} label={pending.length === 1 ? 'Lesson to bill' : 'Lessons to bill'} />
      </StatRow>
      <ThemedText type="small" themeColor="textSecondary">
        Lessons you book with “Charge to member account” are added to your club member account and show up on your monthly club
        statement, with your other club charges.
      </ThemedText>
      {months.length === 0 && (
        <ThemedText type="small" themeColor="textSecondary">
          No lesson charges yet.
        </ThemedText>
      )}
      {months.map((m) => {
        const rows = list.filter((c) => c.billingMonth === m);
        return (
          <Section key={m} title={`${monthName(m)} statement · ${dollars(totalCents(rows))}`}>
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
});
