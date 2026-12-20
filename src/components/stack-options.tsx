import { router } from 'expo-router';
import { getHeaderTitle, Header, HeaderBackButton } from 'expo-router/react-navigation';
import { Platform, View } from 'react-native';

import { HeaderTitle } from '@/components/home-logo';
import { Colors, font } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useColorScheme } from '@/hooks/use-color-scheme';

type HeaderOptions = { headerLeft?: unknown; headerBackVisible?: boolean };
type HeaderProps = { options: object; route: { name: string }; back?: { title: string | undefined; href: string | undefined } };

/** Opened straight from a link or a reload, a screen has no history and so no back arrow: go home instead. */
function HomeBack() {
  const session = useSession();
  const tintColor = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'].link;
  const home = !session ? '/' : session.needsSetup ? '/setup' : (`/${session.role}` as const);
  return <HeaderBackButton tintColor={tintColor} displayMode="minimal" accessibilityLabel="Back" onPress={() => router.replace(home)} />;
}

/**
 * Web: the usual header, inside a banner landmark, so screen readers (and the
 * axe `region` check) find it as the page's header. Phones keep the native one.
 */
function webHeader({ options, route, back }: HeaderProps) {
  const o = options as HeaderOptions;
  const fallback = !back && !o.headerLeft && o.headerBackVisible !== false && route.name !== 'index';
  return (
    <View role="banner" style={{ borderBottomWidth: 1, borderBottomColor: Colors.light.backgroundSelected }}>
      <Header
        {...options}
        {...(fallback ? { headerLeft: () => <HomeBack /> } : {})}
        back={back}
        title={getHeaderTitle(options, route.name)}
      />
    </View>
  );
}

/** Header and background styling shared by every stack, so all views match. */
export function useStackOptions() {
  const c = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  return {
    headerShadowVisible: false,
    headerStyle: { backgroundColor: c.header },
    headerTitleStyle: { ...font(600), fontSize: 16, color: c.text },
    headerTintColor: c.link,
    // The club logo (a button home) next to every page title, when signed in.
    headerTitle: ({ children }: { children: string }) => <HeaderTitle>{children}</HeaderTitle>,
    // The back arrow reads "Back", not the name of the folder behind it ("family, back").
    headerBackTitle: 'Back',
    contentStyle: { backgroundColor: c.page },
    ...(Platform.OS === 'web' ? { header: webHeader } : {}),
  } as const;
}
