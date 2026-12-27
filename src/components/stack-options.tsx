import { router } from 'expo-router';
import { getHeaderTitle, Header, HeaderBackButton } from 'expo-router/react-navigation';
import type { ReactNode } from 'react';
import { Platform, View } from 'react-native';

import { GlassLayer } from '@/components/glass';
import { HeaderTitle } from '@/components/home-logo';
import { useSidebarInset } from '@/components/sidebar';
import { font, Scale } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';

const WEB = Platform.OS === 'web';
const TOP_BAR = { dataSet: { topbar: 'true' } };

type HeaderOptions = { headerLeft?: unknown; headerBackVisible?: boolean };
type HeaderProps = { options: object; route: { name: string }; back?: { title: string | undefined; href: string | undefined } };

/** Opened straight from a link or a reload, a screen has no history and so no back arrow: go home instead. */
function HomeBack() {
  const session = useSession();
  const tintColor = useTheme().link;
  const home = !session ? '/' : session.needsSetup ? '/setup' : (`/${session.role}` as const);
  return <HeaderBackButton tintColor={tintColor} displayMode="minimal" accessibilityLabel="Back" onPress={() => router.replace(home)} />;
}

/**
 * The header's landmark: a pane of glass the page scrolls under (Screen leaves
 * room for it), with a hairline below. Beside the docked sidebar there is none:
 * see PageBar. Other wide pages blend it into the page (src/global.css).
 */
function Banner({ children }: { children: ReactNode }) {
  const theme = useTheme();
  if (useSidebarInset()) return null;
  return (
    <View role="banner" {...TOP_BAR} style={{ borderBottomWidth: 1, borderBottomColor: theme.glassBorder }}>
      <GlassLayer />
      {children}
    </View>
  );
}

/**
 * Web: the usual header, inside a banner landmark, so screen readers (and the
 * axe `region` check) find it as the page's header. Phones keep the native one.
 */
function webHeader({ options, route, back }: HeaderProps) {
  const o = options as HeaderOptions;
  const fallback = !back && !o.headerLeft && o.headerBackVisible !== false && route.name !== 'index';
  return (
    <Banner>
      <Header
        {...options}
        {...(fallback ? { headerLeft: () => <HomeBack /> } : {})}
        back={back}
        title={getHeaderTitle(options, route.name)}
      />
    </Banner>
  );
}

/** Header and background styling shared by every stack, so all views match. */
export function useStackOptions() {
  const c = useTheme();
  return {
    headerShadowVisible: false,
    headerStyle: { backgroundColor: WEB ? 'transparent' : c.header },
    headerTitleStyle: { ...font(600), fontSize: Scale.body.fontSize, color: c.text },
    headerTintColor: c.link,
    // The club logo (a button home) next to every page title, when signed in.
    headerTitle: ({ children }: { children: string }) => <HeaderTitle>{children}</HeaderTitle>,
    // The back arrow reads "Back", not the name of the folder behind it ("family, back").
    headerBackTitle: 'Back',
    contentStyle: { backgroundColor: c.page },
    ...(WEB ? { header: webHeader, headerTransparent: true } : {}),
  } as const;
}
