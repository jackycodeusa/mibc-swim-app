import { StyleSheet, View } from 'react-native';

import { Section } from '@/components/basics';
import { Box, BoxGrid, Fact } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getManagers } from '@/data/api';
import { useData } from '@/data/use-data';
import { useSession } from '@/features/auth/session';
import { ResetPassword } from '@/features/members/reset-password';
import { LoadError } from '@/features/records/load-error';
import { Tag } from '@/features/vouchers/tag';

/** Manager: everyone with a manager account, under the instructors. */
export function ManagerList() {
  const me = useSession()?.accountId;
  const { data: managers, error } = useData(() => getManagers());
  return (
    <Section title="Managers">
      {!managers && error && <LoadError what="Managers" error={error} />}
      <BoxGrid min={320}>
        {(managers ?? []).map((m) => (
          <Box key={m.accountId}>
            <View style={styles.top}>
              <ThemedText style={styles.name}>{m.name}</ThemedText>
              {m.accountId === me ? <Tag label="You" tone="neutral" /> : m.needsSetup && <Tag label="Setup not finished" tone="waiting" />}
            </View>
            <Fact label="Title" value={m.title} />
            <Fact label="Member ID" value={m.memberId} />
            <Fact label="Email" value={m.email} />
            <View style={{ flex: 1 }} />
            {m.accountId !== me && <ResetPassword accountId={m.accountId} name={m.name} />}
          </Box>
        ))}
      </BoxGrid>
    </Section>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  name: { flex: 1, fontSize: 18, lineHeight: 24, fontWeight: 600 },
});
