import { useSyncExternalStore } from 'react';

import { deleteMyAccount, restoreSession, signOutOfBackend, type SignedInAccount } from '@/data/api';
import { rememberMe, saveLastMember } from '@/data/remember';

/**
 * Who is signed in right now. With "Remember me" on (the default), the
 * sign-in is saved on this device, so reloading the app keeps you signed in.
 */
let current: SignedInAccount | null = null;
/** True while the app checks for a saved sign-in, so the login screen doesn't flash. */
let restoring = true;
let restoreStarted = false;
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

/** Check once, at start-up, for a sign-in saved on this device. */
export function startRestore() {
  if (restoreStarted) return;
  restoreStarted = true;
  const giveUp = setTimeout(finish, 6000); // a slow network shouldn't hold the app
  restoreSession()
    .then((account) => {
      if (account && restoring) current = account;
    })
    .finally(() => {
      clearTimeout(giveUp);
      finish();
    });
  function finish() {
    if (!restoring) return;
    restoring = false;
    emit();
  }
}

/** True until the saved sign-in check is done. */
export function useRestoring() {
  return useSyncExternalStore(subscribe, () => restoring, () => restoring);
}

export function setSession(account: SignedInAccount) {
  current = account;
  emit();
}

/** Swap in the account's latest details, e.g. once they finish first-time setup. */
export function updateSession(account: SignedInAccount) {
  if (!current || current.accountId !== account.accountId) return;
  current = { ...account, memberId: account.memberId ?? current.memberId };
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
  await wait(560); // the wave has covered the screen before it switches
  setSession(account);
  // So the login screen can offer "Sign in as Pat" next time, unless Remember
  // me is off (a shared computer): then forget whoever was saved before too.
  if (!rememberMe()) saveLastMember(undefined);
  else if (account.memberId) saveLastMember({ memberId: account.memberId, displayName: account.displayName });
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

/**
 * Delete the signed-in person's account (they typed DELETE), forget them on
 * this device, and go back to the sign-in screen. Throws with a message the
 * screen can show if the server refuses.
 */
export async function deleteAccount(confirm: string) {
  await deleteMyAccount(confirm);
  saveLastMember(undefined);
  current = null;
  emit();
}

/** The signed-in account (with its role), or null when nobody is signed in. */
export function useSession() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
