import { router, useGlobalSearchParams, usePathname, type Href } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { HeaderActions } from '@/components/header-actions';
import { useHeroColors } from '@/components/hero';
import { Icon } from '@/components/icons';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { ControlHeight, Radius, Spacing, Type } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { pageTitle } from '@/features/navigation/page-title';
import { useTheme } from '@/hooks/use-theme';

/**
 * Beside the docked sidebar there is no top bar: the page's name, the bell and
 * the account menu sit on the page itself and scroll away with it. On a hero
 * the name takes the hero's ink and a size smaller, so the headline still leads.
 */
export function PageBar({ onHero }: { onHero: boolean }) {
  const theme = useTheme();
  const hero = useHeroColors();
  const pathname = usePathname();
  const { section } = useGlobalSearchParams<{ section?: string }>();
  const role = useSession()?.role;
  const home = `/${role}`;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace(home as Href));
  return (
    <View role="banner" style={styles.bar}>
      <View style={styles.name}>
        {pathname !== home && (
          <PressScale
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={goBack}
            style={({ hovered }) => [styles.back, hovered && { backgroundColor: theme.backgroundElement }]}>
            <Icon name="chevron-left" color={theme.link} />
          </PressScale>
        )}
        <ThemedText role="heading" aria-level={1} style={onHero ? [Type.h2, { color: hero.text }] : Type.h1} numberOfLines={1}>
          {pageTitle(pathname, section, false)}
        </ThemedText>
      </View>
      <View style={styles.actions}>
        <HeaderActions onHero={onHero} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingTop: Spacing.three,
    paddingHorizontal: Spacing.four,
  },
  name: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  /** The picture sits 8 inside its button, so this puts its own edge on the page's right edge. */
  actions: { marginRight: -Spacing.two },
  back: { width: ControlHeight.mouse, height: ControlHeight.mouse, borderRadius: Radius.button, alignItems: 'center', justifyContent: 'center' },
});
