import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

import { WEB_BASE } from '@/constants/web-base';
import type { SignedInAccount } from '@/data/api';

/** Pages anyone can open, signed in or out. */
export const PUBLIC_PATHS = ['/privacy', '/health-data', '/terms', '/accessibility', '/checkout-done'];

/**
 * The address the app was opened at. Web: the address bar, including
 * ?section=…. Phone: the link that opened the app, such as a lesson slip's QR
 * code (mibcswim://family/sign-lesson?recordId=…), as a path.
 */
export function initialAddress(): string | undefined {
  if (Platform.OS !== 'web') {
    const url = Linking.getLinkingURL();
    return url ? pathFromLink(url) : undefined;
  }
  if (typeof window === 'undefined') return undefined;
  const { pathname, search } = window.location;
  const inApp = WEB_BASE && (pathname === WEB_BASE || pathname.startsWith(`${WEB_BASE}/`));
  return (inApp ? pathname.slice(WEB_BASE.length) || '/' : pathname) + search;
}

/** An app link as a path: "mibcswim://family/x?id=1" is "/family/x?id=1" (the scheme's "host" is the first folder). */
export function pathFromLink(url: string): string | undefined {
  const rest = url.match(/^mibcswim:\/\/\/?([^#]*)/)?.[1];
  return rest ? `/${rest}` : undefined;
}

/**
 * Where to send someone after their saved sign-in comes back. If the address
 * they opened (or reloaded) is one their role may see, they stay on it;
 * otherwise (the login page, sign-up, another role's area, or setup they
 * don't need) they go to their own home, or setup if they haven't done it.
 */
export function landingFor(address: string | undefined, account: SignedInAccount): string {
  const home = account.needsSetup ? '/setup' : `/${account.role}`;
  if (!address) return home;
  const path = address.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (PUBLIC_PATHS.includes(path)) return address;
  if (account.needsSetup) return home;
  if (path === '/setup' || path === '/settings') return address;
  if (path === home || path.startsWith(`${home}/`)) return address;
  return home;
}

/**
 * The page a signed-out person opened (e.g. a lesson slip link from an email).
 * The sign-in screen sends them there once they sign in, if their role may
 * see it. Used once: a later sign-in on the same tab opens the home page.
 */
let openedAddress = initialAddress();
export function takeOpenedAddress(): string | undefined {
  const address = openedAddress;
  openedAddress = undefined;
  return address;
}
