import { router, type Href } from 'expo-router';
import { StyleSheet, useWindowDimensions } from 'react-native';

import { Icon } from '@/components/icons';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { Spacing } from '@/constants/theme';

/**
 * A header link home, for screens opened by a link, a new tab or a reload:
 * those have nothing to go back to, so the header shows no back arrow.
 */
export function HomeLink({ to }: { to: Href }) {
  const theme = useTheme();
  // The logo beside it goes home too, so a narrow phone gives the room to the page's title.
  const narrow = useWindowDimensions().width < 480;
  return (
    <PressScale accessibilityRole="link" accessibilityLabel="Home" onPress={() => router.replace(to)} hitSlop={8} style={[styles.home, narrow && styles.icon]}>
      <Icon name="home" size={20} color={theme.link} />
      {!narrow && <ThemedText type="linkPrimary">Home</ThemedText>}
    </PressScale>
  );
}

/** Stack screen options: a Home link in the header when the screen has no back arrow. */
export function homeWhenNoHistory(to: Href) {
  return ({ navigation }: { navigation: { canGoBack: () => boolean } }) =>
    navigation.canGoBack() ? {} : { headerLeft: () => <HomeLink to={to} /> };
}

const styles = StyleSheet.create({
  icon: { width: 48, height: 48, paddingHorizontal: 0, justifyContent: 'center' },
  home: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
});
