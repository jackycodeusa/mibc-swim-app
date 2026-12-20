import { Platform } from 'react-native';

import type { SignedInAccount } from '@/data/api';

/** Pages anyone can open, signed in or out. */
export const PUBLIC_PATHS = ['/privacy', '/terms', '/checkout-done'];

/** The address the app was opened at (web: the address bar, including ?section=…). */
export function initialAddress(): string | undefined {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
  return window.location.pathname + window.location.search;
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
