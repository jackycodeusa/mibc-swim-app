import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { confirmFamilyMembership } from '@/data/api';
import { ErrorText } from '@/features/manager/field';
import { useAction } from '@/hooks/use-action';

/**
 * Manager: a family that signed up in the app can't book until a manager
 * checks it's a current member and confirms it here. The family is told.
 */
export function ConfirmMembership({ familyId, name, memberId }: { familyId: string; name: string; memberId: string }) {
  const { busy, error, run } = useAction();
  return (
    <View style={styles.wrap}>
      <ThemedText type="small" themeColor="textSecondary">
        Signed up in the app. Check {memberId} is a current member, then confirm so they can book.
      </ThemedText>
      <View style={styles.row}>
        <Button
          title={busy ? 'Confirming…' : 'Confirm membership'}
          disabled={!!busy}
          accessibilityLabel={`Confirm membership: ${name}`}
          onPress={() => void run('confirm', () => confirmFamilyMembership(familyId))}
        />
      </View>
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two, marginTop: Spacing.two },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
