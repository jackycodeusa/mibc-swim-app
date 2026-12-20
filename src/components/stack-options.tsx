import { getHeaderTitle, Header } from 'expo-router/react-navigation';
import { Platform, View } from 'react-native';

import { HeaderTitle } from '@/components/home-logo';
import { Colors, font } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

type HeaderProps = { options: object; route: { name: string }; back?: { title: string | undefined; href: string | undefined } };

/**
 * Web: the usual header, inside a banner landmark, so screen readers (and the
 * axe `region` check) find it as the page's header. Phones keep the native one.
 */
function webHeader({ options, route, back }: HeaderProps) {
  return (
    <View role="banner" style={{ borderBottomWidth: 3, borderBottomColor: Colors.light.tint }}>
      <Header {...options} back={back} title={getHeaderTitle(options, route.name)} />
    </View>
  );
}

/** Header and background styling shared by every stack, so all views match. */
export function useStackOptions() {
  const c = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  return {
    headerShadowVisible: false,
    headerStyle: { backgroundColor: c.header },
    headerTitleStyle: { ...font(800), fontSize: 17, color: c.tint },
    headerTintColor: c.link,
    // The club logo (a button home) next to every page title, when signed in.
    headerTitle: ({ children }: { children: string }) => <HeaderTitle>{children}</HeaderTitle>,
    // The back arrow reads "Back", not the name of the folder behind it ("family, back").
    headerBackTitle: 'Back',
    contentStyle: { backgroundColor: c.page },
    ...(Platform.OS === 'web' ? { header: webHeader } : {}),
  } as const;
}
