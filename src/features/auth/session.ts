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

export function signOut() {
  current = null;
  emit();
  signOutOfBackend().catch(() => {});
}

/** The signed-in account (with its role), or null when nobody is signed in. */
export function useSession() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
