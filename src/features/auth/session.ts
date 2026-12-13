import { useSyncExternalStore } from 'react';

import { signOutOfBackend, type SignedInAccount } from '@/data/api';

/**
 * Who is signed in right now. Kept in memory like the rest of the sample data,
 * so reloading the app signs you out.
 */
let current: SignedInAccount | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return current;
}

export function setSession(account: SignedInAccount) {
  current = account;
  emit();
}

/** Swap in the account's latest details, e.g. once they finish first-time setup. */
export function updateSession(account: SignedInAccount) {
  if (!current || current.accountId !== account.accountId) return;
  current = account;
  emit();
}

/**
 * The little bubble shown while signing in or out, so the switch feels like
 * something happened instead of an instant jump. `done` flips to show a check.
 */
export interface AuthBubble {
  kind: 'in' | 'out';
  done: boolean;
  name?: string;
}

let bubble: AuthBubble | null = null;
const bubbleListeners = new Set<() => void>();
function setBubble(next: AuthBubble | null) {
  bubble = next;
  bubbleListeners.forEach((l) => l());
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function useAuthBubble() {
  return useSyncExternalStore(
    (l) => {
      bubbleListeners.add(l);
      return () => {
        bubbleListeners.delete(l);
      };
    },
    () => bubble,
    () => bubble,
  );
}

/** Show "Signing in…" while the member ID is checked. */
export function showSigningIn() {
  setBubble({ kind: 'in', done: false });
}

/** Sign-in failed: hide the bubble so the error shows. */
export function hideSigningIn() {
  setBubble(null);
}

/** Sign in with the bubble: a short beat, then a check and "Welcome", then the home screen. */
export async function finishSignIn(account: SignedInAccount, open: () => void) {
  await wait(450);
  setSession(account);
  open();
  setBubble({ kind: 'in', done: true, name: account.displayName.split(' ')[0] });
  await wait(900);
  setBubble(null);
}

let signingOut = false;

/** Sign out with the bubble: "Signing out…", then a check, then the login screen. */
export async function signOut() {
  if (signingOut || !current) return;
  signingOut = true;
  const name = current.displayName.split(' ')[0];
  setBubble({ kind: 'out', done: false, name });
  await Promise.all([signOutOfBackend().catch(() => {}), wait(700)]);
  current = null;
  emit();
  setBubble({ kind: 'out', done: true, name });
  await wait(900);
  setBubble(null);
  signingOut = false;
}

/** The signed-in account (with its role), or null when nobody is signed in. */
export function useSession() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
