import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Radius, Spacing } from '@/constants/theme';
import { getFamily } from '@/data/api';
import { useData } from '@/data/use-data';
import { useTheme } from '@/hooks/use-theme';

/**
 * True while a family that signed up in the app waits for a manager to confirm
 * the membership. The server refuses bookings until then (launch.sql section 6);
 * screens show the notice below in place of booking buttons.
 */
export function useMembershipWaiting(familyId: string) {
  const { data: family } = useData(() => getFamily(familyId), [familyId]);
  return family?.membershipConfirmed === false;
}

/** "The club is confirming your membership": in place of booking buttons. `compact` fits a details panel. */
export function MembershipNotice({ compact }: { compact?: boolean }) {
  const theme = useTheme();
  if (compact) {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        The club is confirming your membership. You can book once a manager approves it.
      </ThemedText>
    );
  }
  return (
    <View
      role="status"
      style={[styles.wrap, { backgroundColor: theme.tintSoft, borderColor: theme.backgroundSelected }]}>
      <Icon name="id-card" color={theme.link} />
      <View style={styles.text}>
        <ThemedText type="smallBold">The club is confirming your membership</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          You can book once a manager approves it. Until then, you can look around, add your swimmers and see open times.
          You’ll get a notification when it’s done.
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.three,
    padding: Spacing.three,
    borderWidth: BorderWidth,
    borderRadius: Radius.card,
    maxWidth: 440,
  },
  text: { flex: 1, minWidth: 0, gap: Spacing.one },
});
