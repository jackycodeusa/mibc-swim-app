import { router, type Href } from 'expo-router';
import { StyleSheet } from 'react-native';

import { Icon } from '@/components/icons';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

/**
 * A header link home, for screens opened by a link, a new tab or a reload:
 * those have nothing to go back to, so the header shows no back arrow.
 */
export function HomeLink({ to }: { to: Href }) {
  const theme = useTheme();
  return (
    <PressScale accessibilityRole="link" accessibilityLabel="Home" onPress={() => router.replace(to)} hitSlop={8} style={styles.home}>
      <Icon name="home" size={20} color={theme.link} />
      <ThemedText type="linkPrimary">Home</ThemedText>
    </PressScale>
  );
}

/** Stack screen options: a Home link in the header when the screen has no back arrow. */
export function homeWhenNoHistory(to: Href) {
  return ({ navigation }: { navigation: { canGoBack: () => boolean } }) =>
    navigation.canGoBack() ? {} : { headerLeft: () => <HomeLink to={to} /> };
}

const styles = StyleSheet.create({
  home: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 8 },
});
