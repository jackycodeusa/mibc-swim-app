import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icons';
import { PressScale } from '@/components/motion';
import { useNavItems } from '@/components/sidebar';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, CardShadow, Radius, Spacing } from '@/constants/theme';
import { openSection } from '@/features/navigation/go';
import { useTheme } from '@/hooks/use-theme';

/** What each menu count means, in words. Anything not listed here isn't work waiting on a manager. */
const TODO: Record<string, [one: string, many: string]> = {
  'search-families': ['new family to confirm', 'new families to confirm'],
  programs: ['program signup to approve', 'program signups to approve'],
  trades: ['instructor trade to approve', 'instructor trades to approve'],
  vouchers: ['pay slip to review', 'pay slips to review'],
  billing: ['member to bill', 'members to bill'],
  feedback: ['new note this week', 'new notes this week'],
};

/**
 * On the manager's first page: the other things waiting for them, each a link
 * to its page. Without it, a pay slip or a trade could sit unseen in the menu.
 * Uses the menu's own counts, so nothing is loaded twice. Hidden when clear.
 */
export function NeedsAttention() {
  const theme = useTheme();
  const items = useNavItems().filter((i) => i.count && i.section && i.section in TODO);
  if (items.length === 0) return null;
  return (
    <View style={styles.wrap}>
      <ThemedText type="smallBold">Also waiting for you</ThemedText>
      <View style={styles.row}>
        {items.map((i) => (
          <PressScale
            key={i.key}
            accessibilityRole="link"
            onPress={() => openSection('/manager', i.section!, '/manager')}
            containerStyle={styles.cell}
            style={({ hovered }) => [
              styles.item,
              { backgroundColor: theme.background, borderColor: hovered ? theme.tint : theme.backgroundSelected, boxShadow: CardShadow },
            ]}>
            <Icon name={i.icon} color={theme.link} />
            <ThemedText type="small" style={styles.label}>
              <ThemedText type="smallBold">{i.count} </ThemedText>
              {TODO[i.section!][i.count === 1 ? 0 : 1]}
            </ThemedText>
            <ThemedText themeColor="textSecondary">›</ThemedText>
          </PressScale>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  cell: { flexGrow: 1, flexBasis: 240, maxWidth: 420 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + Spacing.one,
    minHeight: 48,
    paddingHorizontal: Spacing.three,
    borderWidth: BorderWidth,
    borderRadius: Radius.card,
  },
  label: { flex: 1, minWidth: 0 },
});
