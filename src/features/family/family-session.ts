import { useSyncExternalStore } from 'react';

/**
 * Which family is signed in to the Family view. Kept in memory like the rest of
 * the sample data, so reloading the app signs the family out.
 */
export interface FamilySession {
  familyId: string;
  guardianName: string;
}

let current: FamilySession | null = null;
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

export function setFamilySession(session: FamilySession) {
  current = session;
  emit();
}

export function signOutFamily() {
  current = null;
  emit();
}

/** The signed-in family, or null when nobody is signed in. */
export function useFamilySession() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
